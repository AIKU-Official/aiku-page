"use server";

import { catalog } from "@aiku/core";
import { z } from "zod";

import { parseInput, runAction } from "@/lib/actions/run-action";
import { SignedInMember } from "@/lib/auth/callers";
import { memberRights, runOperation, runOperations } from "@/lib/ops/agent";
import type { OperationName } from "@/lib/ops/names";
import type { StepsAnswer } from "@/lib/ops/steps";
import type { ActionResult } from "@/lib/result";

// How the site's own editors read and write: the operations the aiku command and
// the MCP server run, as the signed-in member. The database checks what the member
// may do and keeps every write in the change history, so a page needs no write of
// its own.

const nameSchema = z.custom<OperationName>((name) => catalog.some((op) => op.name === name));
const argsSchema = z.record(z.string(), z.unknown());
const stepSchema = z.object({ name: nameSchema, args: argsSchema });
const BAD_REQUEST = "요청이 올바르지 않습니다.";

export async function runSiteOperation(
  accessToken: unknown,
  name: unknown,
  args: unknown,
): Promise<ActionResult<unknown>> {
  return runAction({ by: new SignedInMember(accessToken), log: "site operation" }, (member) => {
    const step = parseInput(stepSchema, { name, args }, BAD_REQUEST);
    return runOperation(member.id, step.name, step.args);
  });
}

/** An editor's save: its operations as one change, once what the database warns of was accepted. */
export async function runSiteOperations(
  accessToken: unknown,
  steps: unknown,
  accepted: unknown,
): Promise<ActionResult<StepsAnswer>> {
  return runAction({ by: new SignedInMember(accessToken), log: "site operations" }, (member) =>
    runOperations(
      member.id,
      parseInput(z.array(stepSchema).min(1).max(200), steps, BAD_REQUEST),
      parseInput(z.array(z.string()).max(200), accepted, BAD_REQUEST),
    ),
  );
}

/** What the signed-in member may do, for showing them the site's editors; none when signed out. */
export async function getMyRights(accessToken: unknown): Promise<string[]> {
  const rights = await runAction({ by: new SignedInMember(accessToken), log: "rights" }, (member) =>
    memberRights(member.id),
  );
  return rights.ok ? rights.data : [];
}
