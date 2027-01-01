import "server-only";

import { AccessRepository } from "@/lib/access/repository";
import { aikuthonAnchor } from "@/lib/aikuthons/anchor";
import { toGrade } from "@/lib/members/mappers";
import { formatPositions, leadPositions, POSITION_SELECT } from "@/lib/members/positions";
import { NewsRepository } from "@/lib/news/repository";
import type { NewsItem } from "@/lib/news/types";
import { isRank, type Rank } from "@/lib/ranks";
import { PROGRAMS } from "@/lib/studio/programs";
import type { Tables } from "@/lib/supabase/database.types";
import { Repository } from "@/lib/supabase/repository";
import { unwrap } from "@/lib/supabase/unwrap";

import {
  emptyProfile,
  mapProfile,
  type MemberProfile,
  type ProfileAikuthon,
  type ProfileLecture,
  type ProfileSubject,
} from "./profile";

/** Everything a profile's page shows but its projects, which are for members alone. */
export type ProfilePage = {
  subject: ProfileSubject;
  profile: MemberProfile;
  /** The papers and the awards the member is on in the news, newest first. */
  papers: NewsItem[];
  awards: NewsItem[];
  /** AIKUTHONs placed at or run, from the award and organizer records, newest first. */
  aikuthons: ProfileAikuthon[];
  /** Filled from the DeepIntoDeep lectures the member gave, newest first. */
  lectures: ProfileLecture[];
};

type AikuthonRow = Pick<Tables<"aikuthons">, "id" | "edition" | "name" | "starts_on">;
const AIKUTHON_COLUMNS = "aikuthons(id, edition, name, starts_on)" as const;

/** A member's own profile, and what the records say of them beside it. */
export class ProfileRepository extends Repository {
  /** Whether the member made their profile public. */
  async isPublic(memberId: string): Promise<boolean> {
    const row = unwrap(
      await this.db
        .from("member_profiles")
        .select("is_public")
        .eq("member_id", memberId)
        .maybeSingle(),
    );
    return row?.is_public ?? false;
  }

  /** A profile's page, public or not; null for an id that is not on the roster. */
  async page(memberId: string): Promise<ProfilePage | null> {
    const [found, roots] = await Promise.all([
      this.db
        .from("members")
        .select(
          `id, name, department, grade, generations(name), member_profiles(*), ${POSITION_SELECT}`,
        )
        .eq("id", memberId)
        .maybeSingle(),
      new AccessRepository(this.db).roots(),
    ]);
    const row = unwrap(found);
    if (!row) return null;

    const [aikuthons, lectures, news] = await Promise.all([
      this.aikuthonsOf(memberId),
      this.lecturesOf(memberId),
      new NewsRepository().ofMember(memberId),
    ]);
    return {
      papers: news.filter((item) => item.kind === "paper"),
      awards: news.filter((item) => item.kind === "award"),
      aikuthons,
      lectures,
      subject: {
        id: row.id,
        name: row.name,
        generation: row.generations.name,
        department: row.department,
        grade: toGrade(row.grade),
        position: formatPositions(row.public_positions),
        leadOf: leadPositions(row.public_positions),
        isRoot: roots.has(row.id),
      },
      profile: row.member_profiles ? mapProfile(row.member_profiles) : emptyProfile,
    };
  }

  /** The key of the member's picture, if they have one. */
  async avatarOf(memberId: string): Promise<string | null> {
    const row = unwrap(
      await this.db
        .from("member_profiles")
        .select("avatar_path")
        .eq("member_id", memberId)
        .maybeSingle(),
    );
    return row?.avatar_path ?? null;
  }

  /** Keeps what the member wrote, as their first profile or in place of the last. */
  async save(memberId: string, profile: MemberProfile): Promise<void> {
    unwrap(
      await this.db.from("member_profiles").upsert({
        member_id: memberId,
        is_public: profile.isPublic,
        headline: profile.headline,
        tagline: profile.tagline,
        bio: profile.bio,
        avatar_path: profile.avatarPath,
        contact_email: profile.contactEmail,
        github_url: profile.githubUrl,
        instagram_url: profile.instagramUrl,
        linkedin_url: profile.linkedinUrl,
        website_url: profile.websiteUrl,
        focus: profile.focus,
        interests: profile.interests,
        skills: profile.skills,
        experience: profile.experience,
      }),
    );
  }

  private async aikuthonsOf(memberId: string): Promise<ProfileAikuthon[]> {
    const [won, ran, tasks] = await Promise.all([
      this.db
        .from("aikuthon_award_members")
        .select(`aikuthon_awards(rank, prize, team_name, ${AIKUTHON_COLUMNS})`)
        .eq("member_id", memberId),
      this.db.from("aikuthon_organizers").select(AIKUTHON_COLUMNS).eq("member_id", memberId),
      // A coming contest's task stays unsaid until it is revealed (its organizers' profiles too).
      this.db.rpc("revealed_aikuthon_tasks"),
    ]);
    const taskOf = new Map(this.rows(tasks).map((task) => [task.aikuthon_id, task.task_title]));
    const about = (event: AikuthonRow) => ({
      anchor: aikuthonAnchor(event),
      event: event.name,
      task: taskOf.get(event.id) ?? "",
      month: event.starts_on.slice(0, 7).replace("-", "."),
      startsOn: event.starts_on,
    });
    return (
      [
        ...this.rows(won)
          .map((entry) => entry.aikuthon_awards)
          .filter((award) => isRank(award.rank))
          .map((award) => ({
            ...about(award.aikuthons),
            part: "award" as const,
            rank: award.rank as Rank,
            prize: award.prize,
            teamName: award.team_name,
          })),
        ...this.rows(ran).map((entry) => ({
          ...about(entry.aikuthons),
          part: "organizer" as const,
        })),
      ]
        // Newest first; at one event, a placing before running it.
        .sort((a, b) => b.startsOn.localeCompare(a.startsOn) || a.part.localeCompare(b.part))
        .map(({ startsOn: _startsOn, ...entry }) => entry)
    );
  }

  private async lecturesOf(memberId: string): Promise<ProfileLecture[]> {
    const given = this.rows(
      await this.db
        .from("session_talk_speakers")
        .select(
          "session_talks(title, activity_sessions(title, kind, held_on, program_runs(seasons(name))))",
        )
        .eq("member_id", memberId),
    );
    return given
      .map((entry) => entry.session_talks)
      .filter((talk) => talk.activity_sessions.kind === PROGRAMS.deepintodeep.kind)
      .sort((a, b) => b.activity_sessions.held_on.localeCompare(a.activity_sessions.held_on))
      .map((talk) => ({
        // A lecture belongs to its run's season; its session is called "12회" in the database.
        season: talk.activity_sessions.program_runs?.seasons.name ?? "",
        number: talk.activity_sessions.title,
        topic: talk.title,
        date: talk.activity_sessions.held_on,
      }));
  }
}
