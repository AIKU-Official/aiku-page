"use client";

import { useEffect, useState } from "react";

import { getMyRights, runSiteOperation, runSiteOperations } from "@/actions/ops";
import { refreshMemberAccount, useMemberAccount } from "@/lib/auth/member";
import { currentAccessToken } from "@/lib/auth/signed-in-data";
import { type ActionResult, answerOf } from "@/lib/result";
import { putUpload } from "@/lib/storage/keys";

import type { Capability, OperationName } from "./names";
import type { Step, StepsAnswer } from "./steps";

/** What the signed-in account shows, or takes its rights from. */
const ACCOUNT_TABLES = new Set<unknown>([
  "members",
  "generations",
  "member_positions",
  "member_access",
  // Whose days decide when the next generation's officers have their rights.
  "recruitments",
  "recruitment_officers",
]);

/**
 * The account is read again after a write about the one who made it: their name, grade or
 * rights in the menu.
 */
function noteChanges(answers: readonly unknown[]) {
  const about = answers.some((answer) => {
    const { dry_run, tables } = (answer ?? {}) as { dry_run?: unknown; tables?: unknown };
    return !dry_run && Array.isArray(tables) && tables.some((table) => ACCOUNT_TABLES.has(table));
  });
  if (about) void refreshMemberAccount();
}

/** Runs one operation as the signed-in member: what `aiku <area> <action>` does. */
export async function runOp<T = Record<string, unknown>>(
  name: OperationName,
  args: Record<string, unknown>,
): Promise<ActionResult<T>> {
  const result = await answerOf(
    currentAccessToken().then((token) => runSiteOperation(token, name, args)),
  );
  if (result.ok) noteChanges([result.data]);
  return result as ActionResult<T>;
}

/** Runs several as one change, held back while the database warns of something not in `accepted`. */
export async function runOps(
  steps: readonly Step[],
  accepted: readonly string[],
): Promise<ActionResult<StepsAnswer>> {
  const result = await answerOf(
    currentAccessToken().then((token) => runSiteOperations(token, steps, accepted)),
  );
  if (result.ok) noteChanges(result.data.results);
  return result;
}

type PlannedFile = { index: number; path: string; url: string; content_type: string };

/**
 * An operation that carries files in one argument, as the aiku command sends them:
 * a dry run says where each goes, the files go up, and the same call with their
 * places keeps them. `one` for an argument that takes a single file.
 */
export async function runOpWithFiles(
  name: OperationName,
  args: Record<string, unknown>,
  arg: string,
  files: File[],
  one = false,
): Promise<ActionResult<unknown>> {
  const items = files.map((file) => ({ name: file.name, bytes: file.size }));
  const shaped = (list: unknown[]) => ({ ...args, [arg]: one ? list[0] : list });
  const plan = await runOp<{ uploads: PlannedFile[] }>(name, { ...shaped(items), dry_run: true });
  if (!plan.ok) return plan;
  const placed = [...plan.data.uploads].sort((a, b) => a.index - b.index);
  try {
    for (const [i, upload] of placed.entries()) {
      await putUpload(
        { path: upload.path, url: upload.url, contentType: upload.content_type },
        files[i],
      );
    }
  } catch {
    return { ok: false, message: "파일을 업로드하지 못했습니다. 다시 시도해 주세요." };
  }
  return runOp(name, shaped(items.map((item, i) => ({ ...item, path: placed[i].path }))));
}

// One answer for every editor on a page.
let asked: { of: string; at: number; answer: Promise<ReadonlySet<string>> } | null = null;
/** The last answer for each member, shown while a newer one is on its way. */
const known = new Map<string, ReadonlySet<string>>();
const NONE: ReadonlySet<string> = new Set();
/** A page opening asks as soon as it knows the member, not again when their account is read in full. */
const FRESH_MS = 5000;

/** The member's rights, asked anew if the account was read again since (`readAt`). */
const rightsOf = (memberId: string, readAt: number) => {
  if (asked?.of === memberId && asked.at + FRESH_MS > readAt) return asked.answer;
  const answer = currentAccessToken()
    .then(getMyRights)
    .then((result) => {
      // Rights that could not be read are not rights lost: those known are kept.
      if (!result.ok) throw new Error(result.message);
      const rights = new Set(result.data);
      known.set(memberId, rights);
      return rights;
    });
  const mine = { of: memberId, at: Date.now(), answer };
  asked = mine;
  answer.catch(() => {
    if (asked === mine) asked = null;
  });
  return answer;
};

/**
 * Whether the signed-in member may do something ("sessions:write"), for showing an
 * editor's controls; false until known and for everyone else, who see the page as
 * it always was. Asked again whenever the account is read again (on coming back to the
 * tab, after a change of it). The database checks again on every write.
 */
export function useCan(): (capability: Capability) => boolean {
  const account = useMemberAccount();
  const memberId = account?.member?.id ?? null;
  const readAt = account?.rightsAt ?? 0;
  const [rights, setRights] = useState<{ of: string | null; set: ReadonlySet<string> }>(() => ({
    of: memberId,
    set: (memberId && known.get(memberId)) || NONE,
  }));
  useEffect(() => {
    if (!memberId) return;
    let cancelled = false;
    rightsOf(memberId, readAt).then(
      (set) => !cancelled && setRights({ of: memberId, set }),
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [memberId, readAt]);
  return (capability) => rights.of === memberId && rights.set.has(capability);
}
