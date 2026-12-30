import { type NamedPerson } from "@/lib/members/types";
import type { Rank } from "@/lib/ranks";

export type Project = {
  id: string;
  seasonId: string;
  /** Season name, e.g. "26-1" (legacy `period`). */
  period: string;
  title: string;
  /** Field tags without the "#", e.g. ["NLP", "LLM"]. */
  tags: string[];
  markdown: string;
  githubUrl: string | null;
  presentationPath: string | null;
  presentationName: string | null;
  imagePaths: string[];
  /** One sentence shown on the card. */
  oneLine: string;
  /** 1, 2 or 3 for projects placed at the AIKU Conference; null otherwise. */
  awardRank: Rank | null;
  /** Participants, leads first. */
  people: NamedPerson[];
};

/** A project the member took part in; comes from the project records, not from the member. */
export type ProfileProject = {
  id: string;
  title: string;
  season: string;
  role: "lead" | "member";
  awardRank: Rank | null;
  /** The project's one-line summary; "" when it has none. */
  oneLine: string;
};
