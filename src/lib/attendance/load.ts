import "server-only";

import { z } from "zod";

import { unwrap } from "@/lib/actions/admin-action";
import type { AttendanceStatus } from "@/lib/activity/calendar";
import { runOperation } from "@/lib/ops/agent";
import { createAdminClient } from "@/lib/supabase/admin-client";
import { allRows } from "@/lib/supabase/all-rows";
import { todayInKorea } from "@/lib/studio/timeline";

import { listedSessions, sheetNames, STATUSES, type Sheet, type SheetSession } from "./sheet";

/**
 * The sessions so far whose sheet is taken or still to fill (listedSessions), and
 * those of the next day that has one, newest first. 뒤풀이 belong to no program and have none here, by the owner's choice.
 */
export async function loadSheetSessions(): Promise<SheetSession[]> {
  const today = todayInKorea();
  const rows = await allRows((from, to) =>
    createAdminClient()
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

const person = z.object({ id: z.string(), name: z.string(), generation_number: z.number() });
const answer = z.object({
  taken: z.boolean(),
  marks: z.array(
    person.extend({ status: z.enum(STATUSES), reason: z.string(), asked: z.boolean() }),
  ),
  unmarked: z.array(person),
});

/**
 * One session's sheet, through attendance.get: the same answer the command and the MCP
 * tool give, with only whom the session asks. Marks of anyone else (활동 OB who came)
 * stay in the record and are not shown.
 */
export async function loadSheet(actor: string, session: string): Promise<Sheet> {
  const { taken, unmarked, ...all } = answer.parse(
    await runOperation(actor, "attendance.get", { session }),
  );
  const marks = all.marks.filter((mark) => mark.asked);
  return {
    session,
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

export type Deductions = Partial<Record<AttendanceStatus, number>>;

/** What each status costs at this kind of session; nothing in a season that counts no points. */
export async function loadDeductions(session: SheetSession): Promise<Deductions> {
  const db = createAdminClient();
  const [row, rules] = await Promise.all([
    db.from("activity_sessions").select("seasons(counts_points)").eq("id", session.id).single(),
    db
      .from("point_rules")
      .select("attendance_status, points")
      .eq("session_kind", session.kind)
      .not("attendance_status", "is", null),
  ]);
  if (!unwrap(row)?.seasons.counts_points) return {};
  return Object.fromEntries(
    (unwrap(rules) ?? []).map((rule) => [rule.attendance_status, Number(rule.points)]),
  );
}
