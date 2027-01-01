/**
 * Finds files in the uploads bucket (STORAGE_S3_*) that no database row references
 * (a picture picked and then replaced before saving, a form that was abandoned
 * or failed) and deletes them. The Storage GC workflow runs it every night.
 *
 *   pnpm storage:gc                        # local stack: list orphans only (dry run)
 *   pnpm storage:gc --apply                # delete them
 *   pnpm exec tsx --env-file=.env.production.local scripts/storage-gc.ts --min-age-hours=1
 *
 * A file is left alone until it is a day old (--min-age-hours), because it may
 * belong to a form that is still open, and the files of a row that was deleted or
 * changed are kept for 30 days, in which it can be undone. Every column that can hold a file key is
 * read in `referencedPaths`: a new one must be added there, or its files go.
 * A run that would delete more than a small share of the bucket stops instead,
 * since that means the database read went wrong (--force overrides).
 */
import { createClient } from "@supabase/supabase-js";

import { openBucket } from "../src/lib/storage/bucket";
import {
  UPLOAD_BUCKET as BUCKET,
  UPLOAD_SCOPES,
  objectKeyUploadedAt,
} from "../src/lib/storage/keys";
import type { Database } from "../src/lib/supabase/database.types";

const HOUR_MS = 60 * 60 * 1000;
const argValue = (name: string) =>
  process.argv.find((arg) => arg.startsWith(`--${name}=`))?.split("=")[1];
const apply = process.argv.includes("--apply");
const force = process.argv.includes("--force");
const minAgeMs = Number(argValue("min-age-hours") ?? 24) * HOUR_MS;
// How long the files of a deleted or changed row are kept, so that undoing it finds them.
const UNDO_DAYS = 30;
// Workflow logs of this public repository are public: counts only there.
const quiet = Boolean(process.env.CI);
// Above this, a run is treated as a misread database rather than real clutter.
const MAX_DELETE_SHARE = 0.1;
const MAX_DELETE_ALWAYS_ALLOWED = 20;

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secretKey = process.env.SUPABASE_SECRET_KEY;
if (!supabaseUrl || !secretKey) {
  throw new Error(
    "NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY must be set (see .env.example).",
  );
}
if (!Number.isFinite(minAgeMs) || minAgeMs < 0) {
  throw new Error("--min-age-hours must be a number of hours.");
}
const supabase = createClient<Database>(supabaseUrl, secretKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const bucket = openBucket(process.env);

/** Every object as { path, uploadedAt }. Layout: <scope>/<entity id>/<file>. */
async function listObjects() {
  const objects: { path: string; uploadedAt: number }[] = [];
  for (const scope of UPLOAD_SCOPES) {
    for (const object of await bucket.list(`${scope}/`)) {
      objects.push({
        path: object.key,
        // The key's own time when it has one: a copy into another bucket resets LastModified.
        uploadedAt: objectKeyUploadedAt(object.key) ?? object.modifiedAt,
      });
    }
  }
  return objects;
}

// Waits before reading a page again. Supabase now and then refuses the first
// requests of a run with "JWT issued at future" (its servers' clocks differ by a
// moment), which passes within seconds.
const READ_RETRY_SECONDS = [2, 4, 8, 16];

/**
 * Every row of a table, page by page (a single select stops at 1000 rows). A
 * refused page is read again a few times; if it never comes, the run stops, as
 * files must not be judged against a partial read.
 */
async function allRows<Row>(
  read: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: Row[] | null; error: { message: string } | null }>,
): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += 1000) {
    let { data, error } = await read(from, from + 999);
    for (const seconds of READ_RETRY_SECONDS) {
      if (!error) break;
      console.warn(`Read failed (${error.message}); trying again in ${seconds}s.`);
      await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
      ({ data, error } = await read(from, from + 999));
    }
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) return rows;
  }
}

const storageKeyPattern = new RegExp(`(?:${UPLOAD_SCOPES.join("|")})/[^\\s)>"']+`, "g");

async function referencedPaths(): Promise<Set<string>> {
  const referenced = new Set<string>();
  const add = (path: string | null | undefined) => path && referenced.add(path);
  // Keys written inside text (imported legacy content, links to a file).
  const addFromText = (text: string | null | undefined) => {
    for (const match of (text ?? "").matchAll(storageKeyPattern)) add(match[0]);
  };

  const since = new Date(Date.now() - UNDO_DAYS * 24 * HOUR_MS).toISOString();
  const [projects, profiles, talkFiles, undoable] = await Promise.all([
    allRows((from, to) =>
      supabase
        .from("projects")
        .select("id, presentation_path, image_paths, markdown")
        .order("id")
        .range(from, to),
    ),
    allRows((from, to) =>
      supabase
        .from("member_profiles")
        .select("member_id, avatar_path, bio")
        .order("member_id")
        .range(from, to),
    ),
    allRows((from, to) =>
      supabase.from("session_talk_files").select("id, path").order("id").range(from, to),
    ),
    allRows((from, to) =>
      supabase
        .from("admin_change_log")
        .select("id, old_row, admin_change_batches!inner(created_at)")
        .in("table_name", ["projects", "member_profiles", "session_talk_files"])
        .neq("op", "insert")
        .gte("admin_change_batches.created_at", since)
        .order("id")
        .range(from, to),
    ),
  ]);
  for (const project of projects) {
    add(project.presentation_path);
    project.image_paths.forEach(add);
    addFromText(project.markdown);
  }
  for (const profile of profiles) {
    add(profile.avatar_path);
    addFromText(profile.bio);
  }
  talkFiles.forEach((file) => add(file.path));
  // What was deleted or replaced lately and can still be undone: its row would come back.
  for (const { old_row } of undoable) addFromText(JSON.stringify(old_row));

  return referenced;
}

async function main() {
  const [objects, referenced] = await Promise.all([listObjects(), referencedPaths()]);
  const now = Date.now();
  const unreferenced = objects.filter((object) => !referenced.has(object.path));
  const orphans = unreferenced.filter((object) => now - object.uploadedAt > minAgeMs);

  console.log(`${objects.length} file(s) in ${BUCKET}, ${referenced.size} referenced.`);
  const fresh = unreferenced.length - orphans.length;
  if (fresh) console.log(`${fresh} unreferenced file(s) are younger than the minimum age; kept.`);
  if (!orphans.length) {
    console.log("No orphaned files.");
    return;
  }

  for (const scope of UPLOAD_SCOPES) {
    const inScope = orphans.filter((orphan) => orphan.path.startsWith(`${scope}/`));
    if (inScope.length) console.log(`  ${scope}: ${inScope.length} file(s)`);
    if (!quiet) inScope.forEach((orphan) => console.log(`    orphan  ${orphan.path}`));
  }
  if (!apply) {
    console.log(`\n${orphans.length} orphaned file(s). Re-run with --apply to delete them.`);
    return;
  }

  const limit = Math.max(MAX_DELETE_ALWAYS_ALLOWED, Math.floor(objects.length * MAX_DELETE_SHARE));
  if (!force && (referenced.size === 0 || orphans.length > limit)) {
    throw new Error(
      `Refusing to delete ${orphans.length} of ${objects.length} files (limit ${limit}): ` +
        "check the database read, then re-run with --force if this is really clutter.",
    );
  }

  for (let index = 0; index < orphans.length; index += 100) {
    const batch = orphans.slice(index, index + 100).map((orphan) => orphan.path);
    await bucket.remove(batch);
  }
  console.log(`\nDeleted ${orphans.length} orphaned file(s).`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
