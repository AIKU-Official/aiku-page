import "server-only";

import { AccessRepository } from "@/lib/access/repository";
import { PublicRepository } from "@/lib/supabase/repository";

import { mapMember, mapPersonMember } from "./mappers";
import { PERSON_MEMBER_COLUMNS, POSITION_SELECT } from "./positions";
import type { Generation, PersonMember } from "./types";

/** The roster as anyone may read it: name, department, grade, generation and shown titles. */
export class PublicMemberRepository extends PublicRepository {
  /** Every generation with its members, in the roster's order. */
  async generations(): Promise<Generation[]> {
    const [rows, roots] = await Promise.all([
      this.db
        .from("generations")
        .select(`id, name, members(*, member_profiles(is_public, avatar_path), ${POSITION_SELECT})`)
        .order("sort_order")
        .order("created_at")
        .order("sort_order", { referencedTable: "members" })
        .order("created_at", { referencedTable: "members" }),
      new AccessRepository().roots(),
    ]);
    return this.rows(rows).map((row) => ({
      id: row.id,
      name: row.name,
      members: row.members.map((member) => mapMember(member, roots)),
    }));
  }

  /** The name cards of some people by name and generation, in their order; null for one not on the roster. */
  async nameCards(
    people: readonly { name: string; generation: string }[],
  ): Promise<(PersonMember | null)[]> {
    const [answer, roots] = await Promise.all([
      this.db
        .from("members")
        .select(PERSON_MEMBER_COLUMNS)
        .in(
          "name",
          people.map(({ name }) => name),
        ),
      new AccessRepository().roots(),
    ]);
    const rows = this.rows(answer);
    return people.map(({ name, generation }) =>
      mapPersonMember(
        rows.find((row) => row.name === name && row.generations.name === generation) ?? null,
        roots,
      ),
    );
  }
}
