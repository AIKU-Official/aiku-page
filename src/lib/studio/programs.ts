// AIKU's regular programs as Studio shows them: one page each, all
// semesters together, filtered by ?season=. Safe to import anywhere.

import type { SessionKind } from "@/lib/activity/calendar";

export type ProgramSlug = "deepintodeep" | "momentum" | "seminar";

/**
 * Each program's colour, as AIKU uses them: DeepIntoDeep yellow, Momentum sky,
 * Seminar the AIKU green. `accent` is the strong mark (a bar or dot), `chip`
 * a light label with its text and border.
 */
export type ProgramTone = {
  accent: string;
  chip: string;
  /** Recolours the site's green inside it (globals.css); "" keeps the AIKU green. */
  scope: string;
  /** The diagonal tint of the medal and officer cards, in the program's colour. */
  card: string;
  /** The program's name in its colour. */
  text: string;
};

export const PROGRAMS: Record<
  ProgramSlug,
  {
    kind: SessionKind;
    label: string;
    lead: string;
    tone: ProgramTone;
    /**
     * An opened session lays its talks side by side (Momentum's tracks, a
     * Seminar's talks), so its panel and page take the site's full width.
     */
    wide: boolean;
    /**
     * Its sessions have their own page, which a card opens on every screen
     * (Seminar, Momentum). It is one template for every program: the talks,
     * a choice of track where the run has tracks (Momentum from 26-여름), and
     * where the kind's pages are written by members
     * (session_kinds.members_write) each presenter's own form and everyone's
     * reviews. DeepIntoDeep's cards open nothing for now.
     */
    sessionPage: boolean;
    /** Its sessions are lectures: a topic, then who gave it (DeepIntoDeep); otherwise talks, speaker first. */
    lecture: boolean;
  }
> = {
  deepintodeep: {
    kind: "deepintodeep",
    label: "DeepIntoDeep",
    lead: "주니어가 딥러닝의 기본 이론부터 응용 방법론까지 탄탄히 익히는, AIKU만의 커리큘럼으로 이루어진 딥러닝 부트캠프입니다.",
    tone: {
      accent: "bg-amber-400",
      chip: "bg-amber-100 text-amber-800 border-amber-400/50",
      scope: "accent-deepintodeep",
      card: "border-amber-800/10 bg-linear-to-bl from-amber-100/60 to-surface to-70%",
      text: "text-amber-800",
    },
    wide: false,
    sessionPage: false,
    lecture: true,
  },
  momentum: {
    kind: "momentum",
    label: "Momentum",
    lead: "주니어 Momentum과 시니어 Momentum으로 나뉘어 매주 논문을 읽고 발표합니다.",
    tone: {
      accent: "bg-sky-400",
      chip: "bg-sky-100 text-sky-800 border-sky-400/50",
      scope: "accent-momentum",
      card: "border-sky-800/10 bg-linear-to-bl from-sky-100/70 to-surface to-70%",
      text: "text-sky-800",
    },
    wide: true,
    sessionPage: true,
    lecture: false,
  },
  seminar: {
    kind: "seminar",
    label: "Seminar",
    lead: "매주 목요일, 시니어 발표와 프로젝트 진행 공유가 이어지는 정기 세미나입니다.",
    tone: {
      accent: "bg-green-500",
      chip: "bg-green-100 text-green-800 border-green-400/60",
      scope: "",
      card: "border-green-800/10 bg-linear-to-bl from-green-100/70 to-surface to-70%",
      text: "text-green-800",
    },
    wide: true,
    sessionPage: true,
    lecture: false,
  },
};

export const isProgram = (slug: string): slug is ProgramSlug => Object.hasOwn(PROGRAMS, slug);

/** The members' home, shown as "Dashboard" (the code calls it Studio). */
export const DASHBOARD_HREF = "/dashboard";

/** "/dashboard/seminar?season=26-2". */
export const programHref = (slug: ProgramSlug, semester?: string) =>
  `${DASHBOARD_HREF}/${slug}${semester ? `?season=${encodeURIComponent(semester)}` : ""}`;

/** The program whose sessions are of this kind, or null for other kinds. */
export const programOfKind = (kind: string): ProgramSlug | null =>
  (Object.keys(PROGRAMS) as ProgramSlug[]).find((slug) => PROGRAMS[slug].kind === kind) ?? null;

/** "/dashboard/seminar/<session id>": one session's own page. */
export const sessionHref = (slug: ProgramSlug, sessionId: string) =>
  `${DASHBOARD_HREF}/${slug}/${sessionId}`;
