#!/usr/bin/env python3
"""Loads the reviews written on Notion's session pages into session_reviews,
so the site keeps them once Notion is gone. On Notion each member wrote one
review per session, covering all its talks; on the site members review each
talk. So each review is split into one per talk by the headings its writer
put above each talk (src/lib/markdown/review-split.ts, through
scripts/split-reviews.ts): the talk's title or presenter, or its number,
read the way that session's writers numbered their talks. A review the rule
cannot split for sure stays one review of the whole session (talk_id null),
and is counted in the report.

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

Reviews are keyed by their Notion page (source_key "notion:<id>" for a whole
session, "notion:<id>#<talk id>" for its part on one talk), so running this
again updates rather than duplicates, and the rows a review was split into
last time give way to this run's. A writer is linked to the roster member of
that name (Roster: exact name, a generation written beside it is checked); a
name shared by two members, or one not on the roster, stays a plain name and
is reported. Rows without text are skipped. When one member wrote two rows on
one session, their texts are joined in the order written, and that is
reported. A review written on the site, or changed there since it was
imported (revision above 1), is never overwritten or removed, and a review is
not split onto a talk its writer already reviewed on the site. Text over the
site's limit is reported and left out.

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


def split(reviews):
    """Each review's parts per talk, or None, in one run of the shared splitter."""
    done = subprocess.run(["npx", "tsx", "scripts/split-reviews.ts"], input=json.dumps(reviews),
                          capture_output=True, text=True, check=False)
    if done.returncode:
        raise SystemExit(f"split-reviews.ts failed:\n{done.stderr[-2000:]}")
    return json.loads(done.stdout)


def session_talks(session_id):
    """The session's talks in order, each with its presenters' names and member ids."""
    return db.get(
        "/rest/v1/session_talks?select=id,title,session_talk_speakers(member_id,name,members(name))"
        f"&session_id=eq.{session_id}&order=sort_order")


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

planned = []
for session, rows in read:
    label = f"{(session['program_runs'] or {}).get('seasons', {}).get('name', '?')} {session['title']}"
    stored = {r["source_key"] or r["id"]: r for r in db.get(
        f"/rest/v1/session_reviews?select=id,source_key,member_id,talk_id,revision&session_id=eq.{session['id']}")}
    on_site = {r["member_id"] for r in stored.values()
               if r["source_key"] is None and r["member_id"] and r["talk_id"] is None}
    on_site_talks = {(r["member_id"], r["talk_id"]) for r in stored.values()
                     if r["source_key"] is None and r["member_id"] and r["talk_id"]}
    talks = session_talks(session["id"])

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
    planned.append((session, label, stored, on_site, on_site_talks, talks, list(reviews.values())))

# Split every review in one run; reviews of one session share how its writers numbered the talks.
parts_of = iter(split([
    {"session": session["id"], "markdown": row["body"], "talks": [
        {"title": t["title"], "own": bool(row["member_id"]) and any(
            sp["member_id"] == row["member_id"] for sp in t["session_talk_speakers"]),
         "speakers": [(sp["members"] or {}).get("name") or sp["name"] for sp in t["session_talk_speakers"]]}
        for t in talks]}
    for session, _, _, _, _, talks, reviews in planned for row in reviews]))

for session, label, stored, on_site, on_site_talks, talks, reviews in planned:
    for row in reviews:
        parts = next(parts_of)
        base = row["source_key"]
        old_whole = stored.get(base)
        old_parts = {k: r for k, r in stored.items() if k.startswith(base + "#")}
        if row["member_id"] in on_site:
            counts["kept_site"] += 1
            continue
        if any(r["revision"] > 1 for r in [old_whole, *old_parts.values()] if r):
            counts["kept_edited"] += 1
            continue
        if parts and row["member_id"] and any(
                (row["member_id"], talks[p["talk"]]["id"]) in on_site_talks for p in parts):
            report["사이트에서 이미 쓴 발표가 있어 나누지 않음"].append(f"{label} {row['name']}")
            parts = None
        new = ([{**row, "talk_id": talks[p["talk"]]["id"], "body": p["markdown"],
                 "source_key": f"{base}#{talks[p['talk']]['id']}"} for p in parts]
               if parts else [{**row, "talk_id": None}])
        too_long = [r for r in new if len(r["body"]) > MAX_LENGTH]
        if too_long:
            report[f"{MAX_LENGTH:,}자를 넘어 옮기지 않음"].append(f"{label} {row['name']} ({len(too_long[0]['body']):,}자)")
            continue
        keys = {r["source_key"] for r in new}
        stale = [r for k, r in {base: old_whole, **old_parts}.items() if r and k not in keys]
        counts["split" if parts else "whole"] += 1
        counts["parts"] += len(new) if parts else 0
        counts["linked" if row["member_id"] else "unlinked"] += 1
        counts["insert"] += sum(1 for r in new if r["source_key"] not in stored)
        counts["update"] += sum(1 for r in new if r["source_key"] in stored)
        counts["removed"] += len(stale)
        if len(talks) and not parts:
            report["발표별로 나누지 못해 회차 리뷰로 둠"].append(label)
        if apply:
            for r in stale:
                db.delete("session_reviews", f"id=eq.{r['id']}")
            for r in new:
                db.upsert("session_reviews", r, "source_key")

print(f"\nNotion 리뷰 {counts['rows']}개 (빈 리뷰 {counts['empty']}개는 건너뜀)")
print(f"발표별로 나눔: {counts['split']}개 → {counts['parts']}개, 회차 리뷰로 둠: {counts['whole']}개 "
      f"(회원 연결 {counts['linked']}개, 이름만 {counts['unlinked']}개)")
print(f"새로 씀 {counts['insert']}개, 다시 맞춤 {counts['update']}개, 나뉘어 없어지는 이전 행 {counts['removed']}개")
if counts["kept_site"] or counts["kept_edited"]:
    print(f"사이트에서 쓰거나 고친 리뷰라 그대로 둠: {counts['kept_site'] + counts['kept_edited']}개")
for heading, lines in report.items():
    if lines:
        print(f"\n{heading} ({len(lines)})")
        for line, n in sorted(Counter(lines).items()):
            print("  ", line + (f" ×{n}" if n > 1 else ""))
print("\n반영했습니다." if apply else "\n미리보기입니다. 쓰려면 --apply를 붙이세요.")
