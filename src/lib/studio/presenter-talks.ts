import "server-only";

import { randomBytes } from "node:crypto";

import { ActionError } from "@/lib/result";
import {
  createObjectKey,
  fileExtension,
  isObjectKeyOf,
  MAX_PRESENTATION_BYTES,
  PRESENTATION_EXTENSIONS,
  type SignedUpload,
} from "@/lib/storage/keys";
import { removeObjects, signedUpload } from "@/lib/storage/server";
import { todayInKorea } from "@/lib/time/days";

import type { ProgramSlug } from "./programs";
import { ONE_TALK_FILE, presentersWrite, TALK_ADD_DAYS, talksOpen } from "./session-page";
import { SessionRepository } from "./session-repository";
import { type StoredTalk, TalkRepository, type TalkSession } from "./talk-repository";
import type { ProgramSession } from "./types";

/** A session whose presenters fill in their own talks; always one of a program. */
type WritableSession = TalkSession & { program: ProgramSlug };

/**
 * What one presenter does with their own talks on a session page, as they did on the
 * Notion session pages: they add the talk, give its title and keywords, and upload its
 * slides as PDF. A talk, once given, is not deleted here (an admin can, on the admin
 * canvas). Only on sessions whose pages members write (presentersWrite), and only for
 * talks they give. Session talks appear on no public page, so nothing needs rebuilding;
 * each change answers with the session as it now stands.
 */
export class PresenterTalks {
  private readonly talks = new TalkRepository();
  private readonly sessions = new SessionRepository();

  constructor(private readonly presenter: { id: string; name: string }) {}

  /**
   * Adds a talk of theirs to the session, empty, for them to fill in; in a run with
   * tracks, in the track they chose (the database holds every such talk to one of its
   * run's tracks). Asked again after the answer was lost, it adds no second one.
   */
  async add(sessionId: string, trackId: string | null): Promise<ProgramSession> {
    const session = await this.writable(sessionId);
    if (!talksOpen(session, todayInKorea())) {
      throw new ActionError(`발표는 회차 당일부터 ${TALK_ADD_DAYS}일 뒤까지 추가할 수 있습니다.`);
    }
    const track = session.tracks.length ? trackId : null;
    if (session.tracks.length && (!track || !session.tracks.includes(track))) {
      throw new ActionError("발표할 트랙을 선택해 주세요.");
    }
    if (!(await this.talks.givenIn(session.id, this.presenter.id))) {
      await this.talks.add(session.id, track, this.presenter);
    }
    return this.asItStands(session);
  }

  /** Saves the title and keywords of a talk they give. */
  async save(
    talkId: string,
    { title, keywords }: { title: string; keywords: string[] },
  ): Promise<ProgramSession> {
    const { session } = await this.own(talkId);
    await this.talks.update(talkId, { title, keywords });
    return this.asItStands(session);
  }

  /** A one-time URL for uploading a PDF of a talk they give, straight to storage. */
  async requestUpload(talkId: string, name: string, size: number): Promise<SignedUpload> {
    const { talk } = await this.own(talkId);
    if (!(PRESENTATION_EXTENSIONS as readonly string[]).includes(fileExtension(name))) {
      throw new ActionError("발표자료는 PDF로 업로드해 주세요.");
    }
    if (size > MAX_PRESENTATION_BYTES) {
      throw new ActionError(
        `파일 용량이 제한을 초과했습니다. (최대 ${Math.round(MAX_PRESENTATION_BYTES / 1024 / 1024)}MB)`,
      );
    }
    if (talk.files.length) throw new ActionError(ONE_TALK_FILE);
    const path = createObjectKey("talks", talkId, name, randomBytes(8).toString("hex"));
    return signedUpload(path, size);
  }

  /** Lists a PDF just uploaded with requestUpload under the talk. */
  async addFile(
    talkId: string,
    { path, name, bytes }: { path: string; name: string; bytes: number },
  ): Promise<ProgramSession> {
    const { talk, session } = await this.own(talkId);
    if (!isObjectKeyOf(path, "talks", talkId) || fileExtension(path) !== ".pdf") {
      throw new ActionError("발표자료를 다시 업로드해 주세요.");
    }
    // Sent again: the file is listed already, and is not a second one to throw away.
    if (talk.files.some((file) => file.path === path)) return this.asItStands(session);
    if (talk.files.length) {
      await removeObjects([path]);
      throw new ActionError(ONE_TALK_FILE);
    }
    await this.talks.addFile(talkId, { path, name, bytes });
    return this.asItStands(session);
  }

  /**
   * Empties a talk they give, to start it again: its slides are deleted and its title
   * and keywords cleared. The talk and its presenter stay.
   */
  async reset(talkId: string): Promise<ProgramSession> {
    const { talk, session } = await this.own(talkId);
    await this.talks.removeFiles(talkId);
    await removeObjects(talk.files.map((file) => file.path));
    await this.talks.update(talkId, { title: "", keywords: [] });
    return this.asItStands(session);
  }

  /** Removes one file of a talk they give; one that is gone already, asked again, is no error. */
  async removeFile(talkId: string, fileId: string): Promise<ProgramSession> {
    const { talk, session } = await this.own(talkId);
    const file = talk.files.find((row) => row.id === fileId);
    if (file) {
      await this.talks.removeFile(file.id);
      await removeObjects([file.path]);
    }
    return this.asItStands(session);
  }

  /** The session, when its presenters fill in their own talks. */
  private async writable(sessionId: string): Promise<WritableSession> {
    const session = await this.talks.session(sessionId);
    if (!session?.program || !presentersWrite(session)) {
      throw new ActionError("이 일정에는 발표를 직접 추가할 수 없습니다.");
    }
    return { ...session, program: session.program };
  }

  /** A talk they give, on a session whose presenters fill in their talks. */
  private async own(talkId: string): Promise<{ talk: StoredTalk; session: WritableSession }> {
    const talk = await this.talks.find(talkId);
    if (!talk?.speakers.includes(this.presenter.id)) {
      throw new ActionError("본인의 발표만 수정할 수 있습니다.");
    }
    return { talk, session: await this.writable(talk.sessionId) };
  }

  private async asItStands({ id, program }: WritableSession): Promise<ProgramSession> {
    const session = await this.sessions.find(program, id, this.presenter.id);
    if (!session) throw new Error(`session ${id} vanished`);
    return session;
  }
}
