"""Shared helpers for the import scripts: reading an env file, calling the
Supabase REST API with the secret key, the uploads bucket (S3: Cloudflare R2
in production, the local Supabase stack in development), and the season a
date falls in. Imported by every script in this folder (run them from the repo
root as `python3 scripts/<name>.py <env file> [--apply]`).
"""
import datetime
import hashlib
import hmac
import json
import re
import secrets
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ElementTree

# Same name as UPLOAD_BUCKET in src/lib/storage/keys.ts.
BUCKET = "aiku-uploads"
# The site's limit for one slide file (MAX_PRESENTATION_BYTES in keys.ts).
MAX_UPLOAD_BYTES = 50 * 1024 * 1024
# R2's free plan stores 10 GB; imports stop short of it.
STORAGE_BUDGET_BYTES = 9_500 * 1000 * 1000


def read_env(path):
    """KEY=value lines of an env file, quotes removed. Values are never printed."""
    pairs = (line.strip().split("=", 1) for line in open(path) if "=" in line and not line.startswith("#"))
    return {key: value.strip('"') for key, value in pairs}


def script_args():
    """(env file, apply) from the command line: the env file first, --apply to write."""
    if len(sys.argv) < 2:
        raise SystemExit(f"usage: python3 {sys.argv[0]} <env file> [--apply]")
    return sys.argv[1], "--apply" in sys.argv


def _quote(text):
    return urllib.parse.quote(text, safe="-_.~")


class Bucket:
    """The uploads bucket over the S3 API, configured by the STORAGE_S3_*
    variables of an env file (as src/lib/storage/bucket.ts is)."""

    def __init__(self, env, timeout=120):
        try:
            self.endpoint = env["STORAGE_S3_ENDPOINT"].rstrip("/")
            self.access_key = env["STORAGE_S3_ACCESS_KEY_ID"]
            self.secret_key = env["STORAGE_S3_SECRET_ACCESS_KEY"]
        except KeyError as missing:
            raise SystemExit(f"the env file has no {missing.args[0]} (the uploads bucket)")
        self.region = env.get("STORAGE_S3_REGION") or "auto"
        self.timeout = timeout

    def _call(self, method, key="", query=None, data=b"", headers=None):
        """One signed (AWS Signature V4) request; returns the response body."""
        path = urllib.parse.urlsplit(self.endpoint).path + f"/{BUCKET}"
        if key:
            path += "/" + "/".join(_quote(part) for part in key.split("/"))
        query_string = "&".join(f"{_quote(k)}={_quote(v)}" for k, v in sorted((query or {}).items()))
        now = datetime.datetime.now(datetime.timezone.utc)
        stamp, day = now.strftime("%Y%m%dT%H%M%SZ"), now.strftime("%Y%m%d")
        sent = {
            "host": urllib.parse.urlsplit(self.endpoint).netloc,
            "x-amz-content-sha256": hashlib.sha256(data).hexdigest(),
            "x-amz-date": stamp,
            **{name.lower(): value for name, value in (headers or {}).items()},
        }
        names = sorted(sent)
        canonical = "\n".join([
            method, path, query_string,
            "".join(f"{name}:{sent[name].strip()}\n" for name in names),
            ";".join(names), sent["x-amz-content-sha256"],
        ])
        scope = f"{day}/{self.region}/s3/aws4_request"
        to_sign = "\n".join(["AWS4-HMAC-SHA256", stamp, scope, hashlib.sha256(canonical.encode()).hexdigest()])
        signing = ("AWS4" + self.secret_key).encode()
        for part in (day, self.region, "s3", "aws4_request"):
            signing = hmac.new(signing, part.encode(), hashlib.sha256).digest()
        signature = hmac.new(signing, to_sign.encode(), hashlib.sha256).hexdigest()
        sent["authorization"] = (f"AWS4-HMAC-SHA256 Credential={self.access_key}/{scope}, "
                                 f"SignedHeaders={';'.join(names)}, Signature={signature}")
        url = urllib.parse.urlsplit(self.endpoint)._replace(path=path, query=query_string).geturl()
        req = urllib.request.Request(url, method=method, data=data if method == "PUT" else None,
                                     headers={k: v for k, v in sent.items() if k != "host"})
        for attempt in range(3):
            try:
                return urllib.request.urlopen(req, timeout=self.timeout).read()
            except urllib.error.HTTPError as error:
                if method == "DELETE" and error.code == 404:
                    return b""
                raise SystemExit(f"{method} bucket/{key} failed: {error.code} {error.read().decode()[:300]}")
            except (TimeoutError, urllib.error.URLError) as error:
                if attempt == 2:
                    raise SystemExit(f"{method} bucket/{key} failed after 3 tries: {error}")
                time.sleep(2 * (attempt + 1))

    def put(self, key, data, content_type):
        self._call("PUT", key, data=data, headers={"content-type": content_type})

    def remove(self, keys):
        for key in keys:
            self._call("DELETE", key)

    def list(self, prefix=""):
        """[(key, bytes)] of every object under `prefix`."""
        found, token = [], None
        while True:
            query = {"list-type": "2", **({"prefix": prefix} if prefix else {}),
                     **({"continuation-token": token} if token else {})}
            root = ElementTree.fromstring(self._call("GET", query=query))
            for entry in root.findall("{*}Contents"):
                found.append((entry.findtext("{*}Key"), int(entry.findtext("{*}Size") or 0)))
            if root.findtext("{*}IsTruncated") != "true":
                return found
            token = root.findtext("{*}NextContinuationToken")


class SupabaseRest:
    """The project's REST and Storage APIs, called with the secret key."""

    def __init__(self, url, key, timeout=60, site_url=None, env=None):
        self.url, self.key, self.timeout = url.rstrip("/"), key, timeout
        self.site_url = site_url.rstrip("/") if site_url else None
        self.env = env or {}
        self._bucket = None

    @classmethod
    def from_env_file(cls, path, timeout=60):
        env = read_env(path)
        key = env.get("SUPABASE_SECRET_KEY") or env["SUPABASE_SERVICE_ROLE_KEY"]
        return cls(env["NEXT_PUBLIC_SUPABASE_URL"], key, timeout, env.get("NEXT_PUBLIC_SITE_URL"), env)

    @property
    def bucket(self):
        """The uploads bucket of the same env file, opened on first use."""
        if self._bucket is None:
            self._bucket = Bucket(self.env)
        return self._bucket

    def request(self, method, path, body=None, *, prefer=None, headers=None, raw=None):
        """One call; JSON in and out unless `raw` bytes are sent. Exits on an HTTP error."""
        sent = {"apikey": self.key, "Authorization": "Bearer " + self.key, **(headers or {})}
        if prefer:
            sent["Prefer"] = prefer
        data = raw
        if raw is None and body is not None:
            data = json.dumps(body).encode()
            sent["Content-Type"] = "application/json"
        req = urllib.request.Request(self.url + path, method=method, data=data, headers=sent)
        # A slow or dropped connection is tried again (imports are keyed, so a
        # repeated write updates rather than duplicates); an HTTP error is not.
        for attempt in range(3):
            try:
                text = urllib.request.urlopen(req, timeout=self.timeout).read().decode()
                return json.loads(text) if text else None
            except urllib.error.HTTPError as error:
                raise SystemExit(f"{method} {path.split('?')[0]} failed: {error.code} {error.read().decode()[:300]}")
            except (TimeoutError, urllib.error.URLError) as error:
                if attempt == 2:
                    raise SystemExit(f"{method} {path.split('?')[0]} failed after 3 tries: {error}")
                time.sleep(2 * (attempt + 1))

    def get(self, path):
        return self.request("GET", path)

    def insert(self, table, rows, *, returning=False):
        return self.request("POST", f"/rest/v1/{table}", rows, prefer="return=representation" if returning else None)

    def upsert(self, table, row, on_conflict):
        """Insert or update one row keyed by `on_conflict`; returns the stored row."""
        return self.request("POST", f"/rest/v1/{table}?on_conflict={on_conflict}", row,
                            prefer="resolution=merge-duplicates,return=representation")[0]

    def delete(self, table, query):
        return self.request("DELETE", f"/rest/v1/{table}?{query}")

    def rpc(self, function, args):
        return self.request("POST", f"/rest/v1/rpc/{function}", args)

    def upload_pdf(self, scope, entity_id, file_name, data):
        """Puts a PDF in the uploads bucket under <scope>/<entity id>/ with a key
        made as the site makes one (src/lib/storage/keys.ts createObjectKey):
        time, 64 random bits (the bucket is public, so keys must not be
        guessable) and the name in ASCII. Returns the key."""
        stem = re.sub(r"\.pdf$", "", file_name.split("/")[-1], flags=re.I)
        ascii_name = re.sub(r"[^A-Za-z0-9_.-]+", "-", stem).strip("-")[:60] or "file"
        key = f"{scope}/{entity_id}/{int(time.time() * 1000)}-{secrets.token_hex(8)}-{ascii_name}.pdf"
        self.bucket.put(key, data, "application/pdf")
        return key

    def bucket_bytes(self):
        """The total size of the objects in the uploads bucket."""
        return sum(size for _, size in self.bucket.list())

    def remove_objects(self, keys):
        """Deletes objects from the uploads bucket."""
        self.bucket.remove(list(keys))

    def refresh_pages(self, kinds):
        """Asks the site to rebuild the public pages showing these kinds of
        content ("news", "projects", "members", "aikuthons", "recruitments") instead of waiting
        for the hourly refresh. Never fails the import; it only reports."""
        if not self.site_url:
            print("  pages not refreshed: no NEXT_PUBLIC_SITE_URL in the env file")
            return
        req = urllib.request.Request(self.site_url + "/api/revalidate", method="POST",
                                     data=json.dumps({"kinds": list(kinds)}).encode(),
                                     headers={"Authorization": "Bearer " + self.key, "Content-Type": "application/json"})
        try:
            urllib.request.urlopen(req, timeout=30).read()
            print(f"  pages refreshed on {self.site_url}: {', '.join(kinds)}")
        except (TimeoutError, urllib.error.URLError) as error:
            print(f"  pages not refreshed ({error}); they update within the hour")

    def season_of_date(self, apply):
        """A lookup from an ISO day to the id of its season, by the dates stored
        on each season (the seasons table is the record; no month rule here).
        A season not stored yet is made by the database (season_for_date) when
        applying, and reported."""
        known = self.get("/rest/v1/seasons?select=id,name,starts_on,ends_on")

        def season_id(day):
            for season in known:
                if season["starts_on"] <= day[:10] <= season["ends_on"]:
                    return season["id"]
            if not apply:
                print(f"  new season needed for {day[:10]}")
                return None
            made = self.rpc("season_for_date", {"p_day": day[:10], "p_create": True})
            known[:] = self.get("/rest/v1/seasons?select=id,name,starts_on,ends_on")
            print(f"  new season for {day[:10]}: " + next(s["name"] for s in known if s["id"] == made))
            return made

        return season_id


class NotionApi:
    """The Notion API with an integration token (read-only use)."""

    def __init__(self, token):
        self.token = token

    def request(self, path, body=None):
        req = urllib.request.Request(
            "https://api.notion.com/v1/" + path,
            method="POST" if body is not None else "GET",
            headers={"Authorization": "Bearer " + self.token, "Notion-Version": "2022-06-28",
                     "Content-Type": "application/json"},
            data=json.dumps(body).encode() if body is not None else None,
        )
        # Notion allows about three requests a second; on 429 wait as it asks and
        # try again. A slow or dropped connection (reads only) is tried again too.
        for attempt in range(8):
            try:
                return json.load(urllib.request.urlopen(req, timeout=60))
            except urllib.error.HTTPError as error:
                if error.code != 429 or attempt == 7:
                    raise
                time.sleep(float(error.headers.get("Retry-After") or 1.5 * 2**attempt))
            except (TimeoutError, urllib.error.URLError):
                if attempt >= 3:
                    raise
                time.sleep(2 * (attempt + 1))

    def children(self, block_id):
        """Every child block of a page or block, following the pages."""
        out, cursor = [], None
        while True:
            page = self.request(f"blocks/{block_id}/children?page_size=100" + (f"&start_cursor={cursor}" if cursor else ""))
            out += page["results"]
            if not page.get("has_more"):
                return out
            cursor = page["next_cursor"]

    def query_all(self, database_id):
        """Every row of a database, following the pages."""
        rows, cursor = [], None
        while True:
            page = self.request(f"databases/{database_id}/query",
                                {"page_size": 100, **({"start_cursor": cursor} if cursor else {})})
            rows += page["results"]
            if not page.get("has_more"):
                return rows
            cursor = page["next_cursor"]


def person_name(raw):
    """A person as written in Notion, made into a roster-style name, with the
    generation written beside it: "홍길동 (5기)" gives ("홍길동", "5기"); "홍길동."
    gives "홍길동"; a Notion mention shown given name first ("@길동 홍") gives
    "홍길동"."""
    name = raw.strip().rstrip(".").strip()
    generation = None
    found = re.search(r"\s*\((\d+기)\)\s*$", name)
    if found:
        generation, name = found.group(1), name[: found.start()].strip()
    if name.startswith("@"):
        name = name[1:].strip()
        parts = name.split()
        if len(parts) == 2 and len(parts[1]) == 1 and re.fullmatch(r"[가-힣]+", parts[0] + parts[1]):
            name = parts[1] + parts[0]
    return name, generation


class Roster:
    """Roster members by exact name, for linking people written in Notion. A
    name shared by two members, a generation that does not match, or a name
    not on the roster is left unlinked and noted in `report` (a dict of lists).
    `aliases` maps a name as written to the member it is, as "홍길동 (2기)":
    misspellings and nicknames the owner has confirmed. Being names, they live
    in a file under data/, never in the repository."""

    def __init__(self, db, report, aliases=None):
        self.report = report
        self.aliases = aliases or {}
        self.by_name = {}
        for m in db.get("/rest/v1/members?select=id,name,generations(name)"):
            self.by_name.setdefault(m["name"].strip(), []).append((m["id"], m["generations"]["name"]))

    def match(self, raw, missing="명단에 없는 사람 (이름만 저장)"):
        """(name, member id or None) for a person as written."""
        name, generation = person_name(self.aliases.get(raw.strip(), raw))
        found = self.by_name.get(name, [])
        if generation:
            same = [m for m in found if m[1] == generation]
            if found and not same:
                self.report["적힌 기수의 회원이 없어 연결하지 않음"].append(f"{raw} (명단: {', '.join(m[1] for m in found)})")
            found = same
        if len(found) > 1:
            self.report["이름이 같은 회원이 여럿이라 연결하지 않음"].append(name)
        elif not found:
            self.report[missing].append(raw if raw != name else name)
        return name, found[0][0] if len(found) == 1 else None

