import "server-only";

import { z } from "zod";

import { runOperation } from "@/lib/ops/agent";
import { allRows } from "@/lib/supabase/all-rows";
import { Repository } from "@/lib/supabase/repository";
import { todayInKorea } from "@/lib/time/days";

import {
  type Deductions,
  listedSessions,
  type Marks,
  type SaveAnswer,
  type Sheet,
  sheetNames,
  type SheetSession,
  signature,
  STATUSES,
  takeArgs,
} from "./sheet";

const person = z.object({ id: z.string(), name: z.string(), generation_number: z.number() });
const answer = z.object({
  taken: z.boolean(),
  marks: z.array(
    person.extend({ status: z.enum(STATUSES), reason: z.string(), asked: z.boolean() }),
  ),
  unmarked: z.array(person),
});

/**
 * The attendance sheets. A sheet is read and written through the attendance.* operations,
 * as the member who asks: the same answer the command and the MCP tool give, the same
 * check of the right, and one entry in the change history for each save.
 */
export class AttendanceRepository extends Repository {
  /**
   * The sessions so far whose sheet is taken or still to fill (listedSessions), and
   * those of the next day that has one, newest first. 뒤풀이 belong to no program and have none here, by the owner's choice.
   */
  async sessions(): Promise<SheetSession[]> {
    const today = todayInKorea();
    const rows = await allRows((from, to) =>
      this.db
        .from("activity_sessions")
        .select(
          "id, title, number, kind, held_on, seasons(name, counts_points), program_runs(seasons(name)), session_kinds!inner(label, takes_attendance, sort_order, activity_programs!inner(name)), attendance(count)",
        )
        .eq("session_kinds.takes_attendance", true)
        .eq("attendance.status", "present")
        .order("held_on", { ascending: false })
        .order("id")
        .range(from, to),
    );
    const sessions = rows
      .toSorted(
        (a, b) =>
          b.held_on.localeCompare(a.held_on) ||
          a.session_kinds.sort_order - b.session_kinds.sort_order,
      )
      .map((row) => ({
        id: row.id,
        ...sheetNames(row.session_kinds.label, row.number, row.title),
        group: row.session_kinds.activity_programs.name,
        program: row.session_kinds.label,
        order: row.session_kinds.sort_order,
        kind: row.kind,
        date: row.held_on,
        season: row.program_runs?.seasons.name ?? row.seasons.name,
        taken: (row.attendance[0]?.count ?? 0) > 0,
        ahead: row.held_on > today,
        counts: row.seasons.counts_points,
      }));
    const next = sessions.findLast((session) => session.ahead)?.date;
    return listedSessions(sessions, today).filter(
      (session) => !session.ahead || session.date === next,
    );
  }

  /** What each status costs at this kind of session; nothing in a season that counts no points. */
  async deductions(session: SheetSession): Promise<Deductions> {
    if (!session.counts) return {};
    const rules = this.rows(
      await this.db
        .from("point_rules")
        .select("attendance_status, points")
        .eq("session_kind", session.kind)
        .not("attendance_status", "is", null),
    );
    return Object.fromEntries(rules.map((rule) => [rule.attendance_status, Number(rule.points)]));
  }

  /**
   * One session's sheet, with only whom the session asks. Marks of anyone else (활동 OB
   * who came) stay in the record and are not shown.
   */
  async sheet(actorId: string, sessionId: string): Promise<Sheet> {
    const { taken, unmarked, ...all } = answer.parse(
      await runOperation(actorId, "attendance.get", { session: sessionId }),
    );
    const marks = all.marks.filter((mark) => mark.asked);
    return {
      session: sessionId,
      taken,
      members: [...marks, ...unmarked].map(({ id, name, generation_number }) => ({
        id,
        name,
        generation: generation_number,
      })),
      marks: Object.fromEntries([
        ...marks.map(({ id, status, reason }) => [id, { status, reason }]),
        ...unmarked.map(({ id }) => [id, { status: null, reason: "" }]),
      ]),
    };
  }

  /**
   * Saves a whole sheet, no marks at all emptying it. With `base`, the signature of the
   * sheet the marks were made from, a sheet somebody else saved meanwhile is not written
   * over but answered as it is.
   */
  async take(
    actorId: string,
    sessionId: string,
    marks: Marks,
    base: string | null = null,
  ): Promise<SaveAnswer> {
    if (base !== null) {
      const sheet = await this.sheet(actorId, sessionId);
      if (signature(sheet.marks) !== base) return { sheet, conflict: true };
    }
    await runOperation(actorId, "attendance.take", takeArgs(sessionId, marks));
    return { sheet: await this.sheet(actorId, sessionId), conflict: false };
  }
}
