@AGENTS.md

# AIKU homepage: working rules

The site is AIKU's public homepage and its internal management tool. The owner is the society's president; they review on the live site, often from a phone. Reply to them in Korean.

## How to work

- **Think through the whole flow.** When asked for one change, handle the connected cases too (success, failure, retry, signed in or out, coming back later, phone and desktop) without being asked.
- **Same kind of thing, same behaviour.** When one card, panel or control gets a behaviour, give every equivalent one the same behaviour on every screen size (e.g. project and member cards both open a page on phones and an unfolding panel on wider screens). Check the siblings before calling a change done.
- **Verify before reporting.** Drive the change in a real browser with Playwright (desktop 1280 and phone 390), look at the screenshot, and say what was and was not checked. Temporary scripts go in `tests/.<name>.mjs` and are deleted afterwards; screenshots go to the scratchpad, not the repo.
- **Deploy after each verified change.** Commit and push to `main` (Vercel deploys it), then confirm the live site shows it. Commit messages are plain English and say what changed and why.
- **Fresh pages after writes.** Public pages are rebuilt hourly (ISR). Anything that writes content must ask for the affected pages to be rebuilt at once: admin actions through `revalidateContent` (`src/lib/cache/content-paths.ts`), import scripts through `db.refresh_pages([...])`, which calls `/api/revalidate`. New kinds of content get an entry in that one table.
- **Production database.** Schema changes and bulk writes to production need the owner's go-ahead in the conversation. A change whose code depends on a new table or column is pushed only after the migration is applied, or the live page breaks.
- **Read `node_modules/next/dist/docs/` before using a Next.js API you have not used in this repo.**
- **Reuse before writing; no copy-paste patches.** Before adding UI or logic, look for the shared piece and extend it rather than copying class strings or helpers. Current shared pieces: `Pill` and `pillClassName` (`src/components/ui/Pill.tsx`), the medal styling `RankPill` / `RANK_TONES` (`src/components/ui/ranks.tsx`) over `src/lib/ranks.ts`, `FieldTags`, `CenterPeek` with its single motion `PeekMotion` (`src/components/ui/peek-motion.ts`), `CursorTip` / `useCursorPoint` for any box beside the cursor (`src/components/ui/CursorTip.tsx`, rendered at the end of `<body>` so an open peek cannot shift it), icons in `src/components/ui/icons.tsx`, `isPhone()` (`src/lib/ui/viewport.ts`), `useSignedInData` and `currentAccessToken` (`src/lib/auth/signed-in-data.ts`), `signedInMember` (`src/lib/members/signed-in.ts`), and for import scripts `SupabaseRest`, `NotionApi`, `read_env`, `season_name` (`scripts/aiku_db.py`). When a second copy of something appears, move it into a shared module in the same change.

## Three repos: the site, aiku-cli, aiku-mcp

- This repo holds two submodules under `tools/`: `aiku-cli` (`@aiku/core`, the catalog of operations, and `@aiku/cli`, the `aiku` command) and `aiku-mcp` (the MCP server, deployed apart at `mcp.aiku.kr`). All three share this repo's pnpm workspace and lockfile; after cloning, run `git submodule update --init`.
- Everything an agent or the `aiku` command can do is an operation in `@aiku/core`'s catalog backed by one function in the database's `ops` schema, which checks the actor's permission and is logged. A new operation adds both in the same piece of work.
- Schema changes, `ops` functions and their pgTAP tests (`supabase/tests`, run with `pnpm db:test`) live only here; the tool repos hold no SQL. A migration that adds an `ops` function revokes it from PUBLIC, grants it to `aiku_agent` by name and extends `supabase/tests/ops_permissions.test.sql`; then `pnpm db:types:ops` regenerates the types the catalog checks its function names against.
- Changing a tool: commit and push inside the submodule first (to its own `main`), then commit the new pointer here. Never commit a pointer to an unpushed commit. CI warns when a pointer is behind its repo's main.
- Agents reach the database only as the `aiku_agent` role through `ops.*`, never with table access, the service key or `admin_apply_batch`: on the local stack with the password `pnpm db:agent:local` writes to `.env.agent.local`, in production only through aiku-mcp once sign-in exists. The Supabase MCP connector is not used on the production project.

## Data

- **Nothing that is content lives in the source.** Projects, members, profiles, seasons and news are rows in Supabase, in one uniform shape. Page copy that explains the society (About, Activity, Curriculum) is the exception.
- **Keep the schema hierarchical.** `seasons (year, term, starts_on, ends_on) → projects → project_members → members → generations`; `seasons → aikuthons`; `seasons → activity_sessions` (AIKU's whole calendar: sessions with attendance, events, conferences, the university's dates, holidays, notices) `→ attendance → members`; field tags live once in `tags`, linked by `project_tags` and `aikuthon_tags` (written through `set_project_tags` / `set_aikuthon_tags`); each member owns `member_profiles`, `member_student_ids`, `member_accounts`, `member_positions`; `aikuthons` owns `aikuthon_partners`, `aikuthon_tracks`, `aikuthon_awards → aikuthon_award_members → members` and `aikuthon_organizers → members`; recruiting rounds are `recruitments` (generation number; days announced from, open, close, announced until; apply link; not a key to `generations`, whose row comes when the members join), announced by the one `RecruitmentCard` on the home page and Contact; admin saves are `admin_change_batches → admin_change_log`. New data gets its own table with foreign keys rather than a text column to parse. A program session (DeepIntoDeep, Momentum, Seminar) is named by its number, `12회`, or without one by its plain name (`OT`, `개강총회`); the database keeps titles in that form, and a remark such as 뒤풀이 goes in `activity_sessions.note`. Every migration starts with a comment that draws where the table sits and says who may read and write it.
- **AIKU runs on seasons.** A season is the unit of time everywhere: W (겨울) January–February, 1 March–June, S (여름) July–August, 2 September–December. The `seasons` table is the record, and a day's season is the stored season whose dates hold it (`season_for_date` in SQL, `seasonOfDate` in `src/lib/seasons/name.ts`). Names are stored and shown as `26-1`, `26-여름`, `26-2`, `26-겨울`; the only other accepted forms are the aliases `2026-1`, `26-S`, `2026-W`, `2026-겨울` and the like, which are read and normalised, never stored. Say 시즌, not 분기 or 학기. Labels, ordering and term rules come from `src/lib/seasons/name.ts`; never write a season name, a month rule or a fixed list of seasons into a component or script. The same goes for any other standardised value the database holds (kinds, grades, programs): read it from its one module or from the data.
- **After a migration:** apply it locally, regenerate `src/lib/supabase/database.types.ts`, and state in the commit what it adds.
- **Admin change history.** Every save and undo from the admin canvas is logged per row in `admin_change_log` by a trigger, and undone with `admin_revert_batch`. A migration that adds a table also runs `select public.admin_track('new_table');`, or saves and cascades touching it cannot be undone.
- **Independence from Notion is the point of this site.** No Notion links, no Notion-hosted files. Images and slides live in the uploads bucket (Cloudflare R2 in production, reached over S3 through `src/lib/storage/bucket.ts` and `Bucket` in `scripts/aiku_db.py`; the local Supabase stack in development), with only their keys in the database; slides are offered as PDF only. Files no row references are deleted every night by the Storage GC workflow (`scripts/storage-gc.ts`) once they are a day old, so a new column that holds file keys must be read in its `referencedPaths`, or its files are deleted.
- **Imports are scripts, not manual edits.** They are keyed so that running them again updates rather than duplicates, start with a dry run, and write a report of what could not be matched.

## Privacy and secrets

- `data/` holds personal data and is never committed. `.env*.local` files are never committed and their values are never printed.
- Student IDs exist in the database only as keyed hashes. The public roster shows name, department, generation, grade and the president / vice-president title, nothing else.
- Points and attendance records are visible only to the member they belong to and to admins, never publicly.
- A member's profile is private until they make it public; admins can see every profile. Profile pictures are only the ones a member uploaded; pictures from Google or GitHub are not used.
- Receipts, ledgers and application forms may be read to find facts, but account numbers, phone numbers, signatures and the like are never copied anywhere.

## Members and sign-in

- Admins are the current generation's officers (회장, 부회장 of the newest generation in `member_positions`), signed in with their member account; there is no separate admin login. The admin session cookie holds the member id and is honoured only while they are still a current officer (`src/lib/auth/session.ts`, `src/lib/members/officers.ts`).

- One person, one member: an AIKU ID, Google and GitHub all link to the same roster member. Identity is checked with name, joining generation (`가입 기수`) and student ID; replies never say which field was wrong.
- Members two or more generations behind the newest are OB automatically (database trigger) unless pinned.
- Project participants and AIKUTHON winners are matched to roster members by name and shown under their roster name. A match that is a guess is reported to the owner, not applied silently.
- People who are not on the roster stay as plain names with no member link: participants from other societies (e.g. YBIGTA at a joint datathon) and members who withdrew (탈회). Withdrawn members are not added to the roster.

## Design

- White base, restrained, with the tokens in `src/app/globals.css`. Breakpoints are desktop-first: `max-lg:` below 981px, `max-sm:` below 561px. On phones the root font size is reduced, so size things in rem.
- Tag colours: 회장 amber, 부회장 silver; 주니어 sprout green, 시니어 sky, OB sand; prizes gold, silver, bronze for 1등, 2등, 3등. Selected filters are neutral grey; a prize filter wears its medal colour.
- Sibling controls behave alike in every state: selected, hover, focus, disabled. Inputs and buttons in one form are the same height.
- Page heroes keep one height and the same background above and below their divider. Profile pages have no hero.
- Progress is shown on the button that was pressed (its label changes and the form's buttons are disabled), not in a separate status box. A box is for errors.
- Every detail page (a project, a profile, my profile and its editor) starts with `BackLink` (`src/components/navigation/BackLink.tsx`): it goes back step by step along the tab's trail of pages, labelled with the previous page's title, and falls back to the parent list when the page was opened directly. The site's own navigation (header, logo, account menu, footer) starts a new trail, so a page reached from it offers no way back. New detail pages and new navigation links use these too (`SiteNavLink` for the latter).
- Detail views open as a centre peek over a blurred page, full screen on phones (`src/components/ui/CenterPeek.tsx`). A card opens by unfolding in place, with its content at real size the whole way; no scaling tricks.
- Copy is plain Korean. Avoid Konglish; use English where the navigation does (`Contact`, `Members`). Use one word for one thing across the site.
