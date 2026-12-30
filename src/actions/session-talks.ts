"use server";

import { z } from "zod";

import { parseInput, runAction } from "@/lib/actions/run-action";
import type { ActionResult } from "@/lib/result";
import type { SignedUpload } from "@/lib/storage/keys";
import { DashboardMember } from "@/lib/studio/dashboard-member";
import { PresenterTalks } from "@/lib/studio/presenter-talks";
import {
  addTalkSchema,
  talkFileSchema,
  talkFileTargetSchema,
  talkSchema,
  talkTargetSchema,
  talkUploadSchema,
} from "@/lib/studio/schemas";
import type { ProgramSession } from "@/lib/studio/types";
import { memberToken } from "@/lib/validation";

// A presenter fills in their own talk on a session page; what they may do is
// PresenterTalks' to say. The member always comes from the access token.

const signedSchema = z.object({ accessToken: memberToken });

/** The Dashboard member whose access token is in what they send. */
class Presenter extends DashboardMember {
  constructor(private readonly input: unknown) {
    super(signedSchema.safeParse(input).data?.accessToken);
  }

  /** Whoever was signed out meanwhile is told so, not that the Dashboard is closed to them. */
  override async identify() {
    parseInput(signedSchema, this.input);
    return super.identify();
  }
}

/** Runs `work` on the signed-in member's own talks with checked input. */
const presenterAction = <S extends z.ZodType, T>(
  schema: S,
  input: unknown,
  work: (talks: PresenterTalks, data: z.output<S>) => Promise<T>,
): Promise<ActionResult<T>> =>
  runAction(
    {
      by: new Presenter(input),
      log: "session talks",
      failed: "저장하지 못했습니다. 잠시 후 다시 시도해 주세요.",
    },
    (member) => work(new PresenterTalks(member), parseInput(schema, input)),
  );

/** Adds a talk given by the signed-in member to the session, empty, for them to fill in. */
export async function addMyTalk(input: unknown): Promise<ActionResult<ProgramSession>> {
  return presenterAction(addTalkSchema, input, (talks, { sessionId, trackId }) =>
    talks.add(sessionId, trackId),
  );
}

/** Saves the title and keywords of a talk the signed-in member gives. */
export async function saveMyTalk(input: unknown): Promise<ActionResult<ProgramSession>> {
  return presenterAction(talkSchema, input, (talks, { talkId, title, keywords }) =>
    talks.save(talkId, { title, keywords }),
  );
}

/** A one-time URL for uploading a PDF of a talk the signed-in member gives, straight to storage. */
export async function requestTalkUpload(input: unknown): Promise<ActionResult<SignedUpload>> {
  return presenterAction(talkUploadSchema, input, (talks, { talkId, name, size }) =>
    talks.requestUpload(talkId, name, size),
  );
}

/** Lists a PDF just uploaded with requestTalkUpload under the talk. */
export async function addMyTalkFile(input: unknown): Promise<ActionResult<ProgramSession>> {
  return presenterAction(talkFileSchema, input, (talks, { talkId, path, name, bytes }) =>
    talks.addFile(talkId, { path, name, bytes }),
  );
}

/** Empties a talk the signed-in member gives, to start it again. */
export async function resetMyTalk(input: unknown): Promise<ActionResult<ProgramSession>> {
  return presenterAction(talkTargetSchema, input, (talks, { talkId }) => talks.reset(talkId));
}

/** Removes one file of a talk the signed-in member gives. */
export async function removeMyTalkFile(input: unknown): Promise<ActionResult<ProgramSession>> {
  return presenterAction(talkFileTargetSchema, input, (talks, { talkId, fileId }) =>
    talks.removeFile(talkId, fileId),
  );
}
