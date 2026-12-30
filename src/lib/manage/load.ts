import "server-only";

import { z } from "zod";

import { unwrap } from "@/lib/actions/admin-action";
import { type Officers, readOfficers } from "@/lib/members/org-chart";
import type { GivenAccess, RosterGrade } from "@/lib/members/roster-edits";
import { runOperation } from "@/lib/ops/agent";
import { createAdminClient } from "@/lib/supabase/admin-client";

import type { OverviewStats } from "./stats";

// What the 운영자 pages show besides the attendance sheets and the points. Server
// only: each page has checked for an admin before it asks.

/** A roster member with the grade as stored. */
export type RosterEntry = {
  id: string;
  name: string;
  department: string;
  grade: RosterGrade;
  generation: number;
};

/** The whole roster, and the numbers of the generations there are, newest first. */
export async function loadRoster(): Promise<{ generations: number[]; members: RosterEntry[] }> {
  const db = createAdminClient();
  const [generations, members] = await Promise.all([
    db.from("generations").select("number").order("number", { ascending: false }),
    db.from("members").select("id, name, department, grade, generations(number)").order("name"),
  ]);
  const numbers = (unwrap(generations) ?? []).flatMap((row) => row.number ?? []);
  return {
    generations: numbers,
    members: (unwrap(members) ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      department: row.department ?? "",
      grade: row.grade as RosterGrade,
      generation: row.generations.number ?? 0,
    })),
  };
}

/** The officers of the generation in office: positions.list. */
export const loadOfficers = async (actor: string): Promise<Officers> =>
  readOfficers(await runOperation(actor, "positions.list", {}));

const signups = z.object({
  requests: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      generation: z.number().nullable(),
      login_id: z.string().nullable(),
      email: z.string().nullable(),
      attempts: z.number(),
      requested_at_kst: z.string(),
      candidates: z.array(
        z.object({ id: z.string(), name: z.string(), same_generation: z.boolean() }),
      ),
    }),
  ),
});
export type Signup = z.infer<typeof signups>["requests"][number];

/** The sign-up requests waiting for an answer, oldest first: signups.list, as the command reads them. */
export const loadSignups = async (actor: string): Promise<Signup[]> =>
  signups.parse(await runOperation(actor, "signups.list", {})).requests;

const access = z.object({
  members: z.array(
    z.object({
      id: z.string(),
      root: z.boolean(),
      granted: z.enum(["president", "tech", "recruiting"]).nullable(),
    }),
  ),
});

/** The rights members hold apart from a position, by member: access.list. */
export async function loadAccess(actor: string): Promise<Record<string, GivenAccess>> {
  const { members } = access.parse(await runOperation(actor, "access.list", {}));
  return Object.fromEntries(
    members.flatMap(({ id, root, granted }) => {
      const given = root ? "root" : granted;
      return given ? [[id, given]] : [];
    }),
  );
}

const rates = z.array(
  z.object({ generation: z.number(), attended: z.number(), marked: z.number() }),
);
const overview = z.object({
  counts_points: z.boolean(),
  threshold: z.number(),
  generations: z.array(z.number()),
  months: z.array(z.object({ month: z.string(), rates })),
  programs: z.array(z.object({ program: z.string(), rates })),
  members: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      generation: z.number(),
      points: z.number().nullable(),
      absences: z.number(),
      talks: z.number(),
    }),
  ),
});

/** The figures behind the overview's plots, for the period a season is in: overview.stats. */
export const loadOverviewStats = async (actor: string, season: string): Promise<OverviewStats> =>
  overview.parse(await runOperation(actor, "overview.stats", { season }));
