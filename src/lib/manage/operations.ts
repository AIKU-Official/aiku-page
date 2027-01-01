import "server-only";

import { z } from "zod";

import { type AccessHolder, readAccess } from "@/lib/members/access";
import { type Officers, readOfficers } from "@/lib/members/org-chart";
import { runOperation } from "@/lib/ops/agent";
import type { OperationName } from "@/lib/ops/names";

import type { OverviewStats } from "./stats";
import { readTransition, type Transition } from "./transition";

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

const newest = z.object({ newest_number: z.number() });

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

/**
 * What the 운영자 pages show besides the attendance sheets and the points, read by the
 * operations the aiku command runs, as the admin who opened the page.
 */
export class ManageOperations {
  constructor(private readonly actor: string) {}

  /** The officers of the generation in office: positions.list. */
  inOffice(): Promise<Officers> {
    return this.officers();
  }

  /** How the change to the next generation stands, null while none is recruited: transition.get. */
  async transition(): Promise<Transition | null> {
    return readTransition(await this.run("transition.get"));
  }

  /** The officers of a generation beside those of the one before it: positions.list of each. */
  async handoverTo(generation: number): Promise<{ office: Officers; next: Officers }> {
    const [office, next] = await Promise.all([
      this.officers(generation - 1),
      this.officers(generation),
    ]);
    return { office, next };
  }

  /** The newest generation whose season has started, by which the grades go: positions.list. */
  async newestGeneration(): Promise<number> {
    return newest.parse(await this.run("positions.list")).newest_number;
  }

  private async officers(generation?: number): Promise<Officers> {
    return readOfficers(await this.run("positions.list", { generation }));
  }

  /** The sign-up requests waiting for an answer, oldest first: signups.list. */
  async signups(): Promise<Signup[]> {
    return signups.parse(await this.run("signups.list")).requests;
  }

  /** Everyone on the roster with their right, the highest first: access.list. */
  async access(): Promise<AccessHolder[]> {
    return readAccess(await this.run("access.list", { all: true }));
  }

  /** The figures behind the overview's plots, for the period a season is in: overview.stats. */
  async overview(season: string): Promise<OverviewStats> {
    return overview.parse(await this.run("overview.stats", { season }));
  }

  private run(name: OperationName, args: Record<string, unknown> = {}): Promise<unknown> {
    return runOperation(this.actor, name, args);
  }
}
