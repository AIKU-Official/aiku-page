"""Copies every file of the old Supabase Storage bucket into the uploads bucket
(Cloudflare R2), under the same keys, so the paths stored in the database
keep working.

  python3 scripts/storage-move-to-r2.py .env.production.local            # dry run
  python3 scripts/storage-move-to-r2.py .env.production.local --apply    # copy
  python3 scripts/storage-move-to-r2.py .env.production.local --remove-source

Keyed by object key: a file already in R2 with the same size is skipped, so it
can run again after the switch to pick up anything uploaded to Supabase in
between. --remove-source deletes the Supabase copies, and only once every one
of them is in R2 with the same size.
"""
import sys
import urllib.request

from aiku_db import BUCKET, SupabaseRest, script_args


def supabase_objects(db):
    """{key: bytes} of the Supabase Storage bucket (<scope>/<entity>/<file>)."""
    def listing(prefix):
        out, offset = [], 0
        while True:
            page = db.request("POST", f"/storage/v1/object/list/{BUCKET}",
                              {"prefix": prefix, "limit": 1000, "offset": offset})
            out += page
            if len(page) < 1000:
                return out
            offset += 1000

    found = {}
    for scope in listing(""):
        for entry in listing(scope["name"]):
            if entry.get("id"):
                found[f"{scope['name']}/{entry['name']}"] = (entry.get("metadata") or {}).get("size", 0)
                continue
            for file in listing(f"{scope['name']}/{entry['name']}"):
                if file.get("id"):
                    found[f"{scope['name']}/{entry['name']}/{file['name']}"] = (file.get("metadata") or {}).get("size", 0)
    return found


def download(db, key):
    req = urllib.request.Request(f"{db.url}/storage/v1/object/{BUCKET}/{key}",
                                 headers={"apikey": db.key, "Authorization": "Bearer " + db.key})
    with urllib.request.urlopen(req, timeout=120) as response:
        return response.read(), response.headers.get("Content-Type") or "application/octet-stream"


def main():
    env_file, apply = script_args()
    remove_source = "--remove-source" in sys.argv
    db = SupabaseRest.from_env_file(env_file)

    source = supabase_objects(db)
    target = dict(db.bucket.list())
    missing = {key: size for key, size in source.items() if target.get(key) != size}
    mb = lambda n: f"{n / 1_000_000:.1f} MB"
    print(f"Supabase: {len(source)} files, {mb(sum(source.values()))}")
    print(f"R2:       {len(target)} files, {mb(sum(target.values()))}")
    print(f"R2에 없는 파일: {len(missing)}개, {mb(sum(missing.values()))}")

    if remove_source:
        if missing:
            raise SystemExit("R2에 아직 없는 파일이 있어 Supabase 쪽을 지우지 않았습니다. 먼저 --apply로 옮기세요.")
        keys = list(source)
        for start in range(0, len(keys), 100):
            db.request("DELETE", f"/storage/v1/object/{BUCKET}", {"prefixes": keys[start:start + 100]})
        print(f"Supabase에서 {len(keys)}개를 지웠습니다.")
        return

    if not apply:
        print("dry run: --apply로 실제로 옮깁니다.")
        return

    failed = []
    for index, (key, size) in enumerate(sorted(missing.items()), 1):
        try:
            data, content_type = download(db, key)
            if len(data) != size:
                raise ValueError(f"size {len(data)} != {size}")
            db.bucket.put(key, data, content_type)
        except (OSError, ValueError, SystemExit) as error:
            failed.append(f"{key}: {error}")
            continue
        if index % 25 == 0 or index == len(missing):
            print(f"  {index}/{len(missing)}", flush=True)

    after = dict(db.bucket.list())
    still = [key for key, size in source.items() if after.get(key) != size]
    print(f"옮긴 뒤 R2: {len(after)} files, {mb(sum(after.values()))}")
    if failed or still:
        print(f"옮기지 못한 파일 ({len(still)})")
        for line in failed or still:
            print("  " + line)
    else:
        print("모든 파일이 R2에 있습니다.")


if __name__ == "__main__":
    main()
