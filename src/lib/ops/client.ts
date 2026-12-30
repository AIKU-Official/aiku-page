"use client";

import { useEffect, useState } from "react";

import { getMyRights, runSiteOperation } from "@/actions/ops";
import type { ActionResult } from "@/lib/actions/result";
import { useMemberAccount } from "@/lib/auth/member";
import { currentAccessToken } from "@/lib/auth/signed-in-data";
import { putUpload } from "@/lib/storage/keys";

import type { Capability, OperationName } from "./names";

/** Runs one operation as the signed-in member: what `aiku <area> <action>` does. */
export async function runOp<T = Record<string, unknown>>(
  name: OperationName,
  args: Record<string, unknown>,
): Promise<ActionResult<T>> {
  try {
    return (await runSiteOperation(await currentAccessToken(), name, args)) as ActionResult<T>;
  } catch {
    return { ok: false, message: "서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요." };
  }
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

// Asked once a tab for each member; every editor on a page shares the answer.
const asked = new Map<string, Promise<ReadonlySet<string>>>();
const known = new Map<string, ReadonlySet<string>>();
const NONE: ReadonlySet<string> = new Set();

const rightsOf = (memberId: string) => {
  let answer = asked.get(memberId);
  if (!answer) {
    answer = currentAccessToken()
      .then(getMyRights)
      .then((list) => {
        const rights = new Set(list);
        known.set(memberId, rights);
        return rights;
      });
    answer.catch(() => asked.delete(memberId));
    asked.set(memberId, answer);
  }
  return answer;
};

/**
 * Whether the signed-in member may do something ("sessions:write"), for showing an
 * editor's controls; false until known and for everyone else, who see the page as
 * it always was. The database checks again on every write.
 */
export function useCan(): (capability: Capability) => boolean {
  const memberId = useMemberAccount()?.member?.id ?? null;
  const [rights, setRights] = useState<{ of: string | null; set: ReadonlySet<string> }>(() => ({
    of: memberId,
    set: (memberId && known.get(memberId)) || NONE,
  }));
  useEffect(() => {
    if (!memberId) return;
    let cancelled = false;
    rightsOf(memberId).then(
      (set) => !cancelled && setRights({ of: memberId, set }),
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [memberId]);
  return (capability) => rights.of === memberId && rights.set.has(capability);
}
