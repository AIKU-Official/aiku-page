import "server-only";

import { Repository } from "@/lib/supabase/repository";
import { unwrap } from "@/lib/supabase/unwrap";
import { idSchema } from "@/lib/validation";

import type { RosterGrade } from "./grades";
import type { RosterEntry } from "./types";

/** The roster as the site itself reads it, whoever is asking checked beforehand. */
export class MemberRepository extends Repository {
  /** Whether a member has this id, which may be anything typed in an address. */
  async exists(id: string): Promise<boolean> {
    if (!idSchema.safeParse(id).success) return false;
    const member = unwrap(await this.db.from("members").select("id").eq("id", id).maybeSingle());
    return member !== null;
  }

  /** Whether an uploaded picture is the one a public profile shows now. */
  async isPublicPicture(key: string): Promise<boolean> {
    const profile = unwrap(
      await this.db
        .from("member_profiles")
        .select("member_id")
        .eq("avatar_path", key)
        .eq("is_public", true)
        .maybeSingle(),
    );
    return profile !== null;
  }

  /** A member's grade as stored, and the titles they hold in the generation in office. */
  async standing(id: string): Promise<{ grade: string; titles: string[] }> {
    const [member, titles] = await Promise.all([
      this.db.from("members").select("grade").eq("id", id).single(),
      this.db.rpc("member_titles", { p_member: id }),
    ]);
    return { grade: unwrap(member)!.grade, titles: unwrap(titles) ?? [] };
  }

  /** The whole roster by name, and the numbers of the generations there are, newest first. */
  async roster(): Promise<{ generations: number[]; members: RosterEntry[] }> {
    const [generations, members] = await Promise.all([
      this.db.from("generations").select("number").order("number", { ascending: false }),
      this.db
        .from("members")
        .select("id, name, department, grade, generations(number)")
        .order("name"),
    ]);
    return {
      generations: this.rows(generations).flatMap((row) => row.number ?? []),
      members: this.rows(members).map((row) => ({
        id: row.id,
        name: row.name,
        department: row.department ?? "",
        grade: row.grade as RosterGrade,
        generation: row.generations.number ?? 0,
      })),
    };
  }
}
