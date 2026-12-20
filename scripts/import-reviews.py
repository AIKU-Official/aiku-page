#!/usr/bin/env python3
"""Loads the reviews written on Notion's session pages into session_reviews,
so the site keeps them once Notion is gone. On Notion each member wrote one
review per session, covering all its talks, so they come in as reviews of the
session, without a talk (talk_id null); on the site members review each talk.

    python3 scripts/import-reviews.py .env.local            # dry run: report only
    python3 scripts/import-reviews.py .env.local --apply    # write

Source (NOTION_TOKEN, read only): the review table ("Seminar Review") on each
session page of the kinds whose pages members write (session_kinds.
members_write: Seminar), found through activity_sessions.notion_page_id. Each
row is one person's review: its title is the writer's name, its "Review"
column the text. The text comes in as the site's rich text (Markdown), with
its typed lists made real lists and its bold, italic, underline,
strikethrough, code and links kept, through scripts/notion-text-markdown.ts,
the converter the site's editor shares; a text whose marks Markdown cannot
hold comes in without them, and is reported.

Reviews are keyed by their Notion page (source_key "notion:<id>"), so running
this again updates rather than duplicates. A writer is linked to the roster
member of that name (Roster: exact name, a generation written beside it is
checked); a name shared by two members, or one not on the roster, stays a
plain name and is reported. Rows without text are skipped. When one member
wrote two rows on one session (the site keeps one per session), their texts
are joined in the order written, and that is reported. A review written on
the site, or changed there since it was imported (revision above 1), is never
overwritten; neither is anything deleted. Text over the site's limit is
reported and left out.

Only the writer and the admins see a review, so no public page is rebuilt.
Names and review texts are never printed: the report gives counts, and names
only for writers who could not be linked.
"""
import json
import subprocess
from pathlib import Path
from collections import Counter, defaultdict

from aiku_db import NotionApi, Roster, SupabaseRest, read_env, script_args

# session_reviews_body_length (REVIEW_MAX_LENGTH in src/lib/studio/session-page.ts).
MAX_LENGTH = 10_000

env_file, apply = script_args()
db = SupabaseRest.from_env_file(env_file)
notion = NotionApi(read_env(".env.local")["NOTION_TOKEN"])
report = defaultdict(list)
# Writers' names the owner has confirmed (a misspelling, a nickname, or which
# of two members of one name), as {"written": "이름 (N기)"}: names, so kept in data/.
ALIASES = Path("data/review-name-aliases.json")
roster = Roster(db, report, json.loads(ALIASES.read_text()) if ALIASES.exists() else None)
counts = Counter()


def plain(prop):
    """The text of a title or rich_text property, line breaks kept."""
    return "".join(part.get("plain_text", "") for part in prop.get(prop["type"], [])).strip()


def to_markdown(cells):
    """Notion rich_text arrays as the site's Markdown, in one run of the shared converter."""
    done = subprocess.run(["npx", "tsx", "scripts/notion-text-markdown.ts"], input=json.dumps(cells),
                          capture_output=True, text=True, check=False)
    if done.returncode:
        raise SystemExit(f"notion-text-markdown.ts failed:\n{done.stderr[-2000:]}")
    return json.loads(done.stdout)


def review_rows(page_id):
    """(created, notion id, writer as written, rich_text parts) for each review on a session page."""
    out = []
    for block in notion.children(page_id):
        if block["type"] != "child_database" or "review" not in block["child_database"]["title"].lower():
            continue
        for row in notion.query_all(block["id"]):
            props = row["properties"]
            title = next((p for p in props.values() if p["type"] == "title"), None)
            text = props.get("Review") or next((p for p in props.values() if p["type"] == "rich_text"), None)
            out.append((row["created_time"], row["id"], plain(title) if title else "",
                        text.get(text["type"], []) if text else []))
    return sorted(out, key=lambda r: (r[0], r[1]))


kinds = [k["code"] for k in db.get("/rest/v1/session_kinds?select=code&members_write=is.true")]
sessions = db.get(
    "/rest/v1/activity_sessions?select=id,title,held_on,notion_page_id,program_runs(seasons(name))"
    f"&kind=in.({','.join(kinds)})&notion_page_id=not.is.null&order=held_on"
)
print(f"리뷰를 읽을 회차: {len(sessions)}개 ({', '.join(kinds)})")

# Read every session first, so all texts go through the converter in one run.
read = [(session, review_rows(session["notion_page_id"])) for session in sessions]
cells = [parts for _, rows in read for *_, parts in rows]
texts = iter(to_markdown(cells))

for session, rows in read:
    label = f"{(session['program_runs'] or {}).get('seasons', {}).get('name', '?')} {session['title']}"
    stored = {r["source_key"]: r for r in db.get(
        f"/rest/v1/session_reviews?select=id,source_key,member_id,revision&session_id=eq.{session['id']}"
        "&talk_id=is.null")}
    on_site = {r["member_id"] for r in stored.values() if r["source_key"] is None and r["member_id"]}

    # One review per linked member; unlinked writers each keep their own.
    reviews = {}
    for (created, notion_id, writer, _), converted in zip(rows, texts):
        counts["rows"] += 1
        text = converted["markdown"]
        if not text:
            counts["empty"] += 1
            continue
        if not writer:
            report["이름 없는 리뷰 (건너뜀)"].append(label)
            continue
        name, member_id = roster.match(writer, missing="명단에 없는 작성자 (이름만 저장)")
        if converted["marksDropped"]:
            report["서식(굵게 등)을 옮기지 못해 글만 옮김"].append(f"{label} {name}")
        key = member_id or f"notion:{notion_id}"
        if key in reviews:
            reviews[key]["body"] += "\n\n&nbsp;\n\n" + text
            report["한 회차에 리뷰를 두 번 써서 합침"].append(f"{label} {name}")
        else:
            reviews[key] = {"session_id": session["id"], "member_id": member_id, "name": name,
                            "body": text, "source_key": f"notion:{notion_id}"}

    for row in reviews.values():
        old = stored.get(row["source_key"])
        if row["member_id"] in on_site:
            counts["kept_site"] += 1
            continue
        if old and old["revision"] > 1:
            counts["kept_edited"] += 1
            continue
        if len(row["body"]) > MAX_LENGTH:
            report[f"{MAX_LENGTH:,}자를 넘어 옮기지 않음"].append(f"{label} {row['name']} ({len(row['body']):,}자)")
            continue
        counts["update" if old else "insert"] += 1
        counts["linked" if row["member_id"] else "unlinked"] += 1
        if apply:
            db.upsert("session_reviews", row, "source_key")

print(f"\nNotion 리뷰 {counts['rows']}개 (빈 리뷰 {counts['empty']}개는 건너뜀)")
print(f"새로 옮김 {counts['insert']}개, 다시 맞춤 {counts['update']}개 "
      f"(회원 연결 {counts['linked']}개, 이름만 {counts['unlinked']}개)")
if counts["kept_site"] or counts["kept_edited"]:
    print(f"사이트에서 쓰거나 고친 리뷰라 그대로 둠: {counts['kept_site'] + counts['kept_edited']}개")
for heading, lines in report.items():
    if lines:
        print(f"\n{heading} ({len(lines)})")
        for line, n in sorted(Counter(lines).items()):
            print("  ", line + (f" ×{n}" if n > 1 else ""))
print("\n반영했습니다." if apply else "\n미리보기입니다. 쓰려면 --apply를 붙이세요.")
