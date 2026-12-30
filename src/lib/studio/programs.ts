// AIKU's regular programs as Studio shows them: one page each, all
// semesters together, filtered by ?season=. Safe to import anywhere.

import type { SessionKind } from "@/lib/activity/calendar";

import { MEETINGS, meetingDays } from "./meetings";

export type ProgramSlug = "deepintodeep" | "junior-momentum" | "senior-momentum" | "seminar";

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

/** What is no program's own on the calendar and in TODO: Networking Day, and in plain grey everything else (Others). */
export const NETWORKING_TONE = {
  chip: "bg-violet-100 text-violet-800 border-violet-800/20",
  accent: "bg-violet-800/60",
};
export const OTHERS_TONE = {
  chip: "bg-surface text-body border-line-strong",
  accent: "bg-gray-800/30",
};
/** An entry of the calendar that belongs to Networking Day. */
export const isNetworking = (event: { program: string | null }) =>
  event.program === "networkingday";

/** Both Momentums wear Momentum's sky. */
const MOMENTUM_TONE: ProgramTone = {
  accent: "bg-sky-400",
  chip: "bg-sky-100 text-sky-800 border-sky-400/50",
  scope: "accent-momentum",
  card: "border-sky-800/10 bg-linear-to-bl from-sky-100/70 to-surface to-70%",
  text: "text-sky-800",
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
     * Its sessions open (Seminar, Momentum): a card unfolds into a panel, with
     * a page of its own behind it, which phones open instead. It is one template for every program: the talks,
     * a choice of track where the run has tracks (Momentum from 26-여름), and
     * where the kind's pages are written by members
     * (session_kinds.members_write) each presenter's own form.
     * DeepIntoDeep's cards open nothing for now.
     */
    sessionPage: boolean;
    /** Its sessions are lectures: a topic, then who gave it (DeepIntoDeep); otherwise talks, speaker first. */
    lecture: boolean;
    /**
     * The grade whose program it is, for a program of one grade only (the two
     * Momentums): the Dashboard shows a junior or a senior only their own. Null
     * for a program everyone sees.
     */
    grade: "junior" | "senior" | null;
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
    grade: null,
  },
  // Momentum is two programs in one colour and one menu (MOMENTUM_PROGRAMS):
  // Junior Momentum is new; every Momentum before it was the seniors', whose
  // kind kept the code momentum.
  "junior-momentum": {
    kind: "juniormomentum",
    label: "Junior Momentum",
    lead: "주니어가 논문을 함께 읽고 발표하며 논문 리뷰에 익숙해지는 Momentum입니다.",
    tone: MOMENTUM_TONE,
    wide: true,
    sessionPage: true,
    lecture: false,
    grade: "junior",
  },
  "senior-momentum": {
    kind: "momentum",
    label: "Senior Momentum",
    lead: "시니어가 트랙별로 나뉘어 논문 내용 자체에 집중하는 심화 리뷰를 발표합니다.",
    tone: MOMENTUM_TONE,
    wide: true,
    sessionPage: true,
    lecture: false,
    grade: "senior",
  },
  seminar: {
    kind: "seminar",
    label: "Seminar",
    lead: `${meetingDays(MEETINGS.seminar)}, 시니어 발표와 프로젝트 진행 공유가 이어지는 정기 세미나입니다.`,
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
    grade: null,
  },
};

export const isProgram = (slug: string): slug is ProgramSlug => Object.hasOwn(PROGRAMS, slug);

/** Every program, in the order a week runs: the Dashboard's cards and the calendar's lanes. */
export const PROGRAM_SLUGS = Object.keys(PROGRAMS) as ProgramSlug[];

/**
 * The programs a member's Dashboard shows: every one, except that a junior
 * does not see Senior Momentum, nor a senior Junior Momentum. 활동 OB sees both.
 */
export const dashboardPrograms = (grade: string | null | undefined): ProgramSlug[] =>
  PROGRAM_SLUGS.filter((slug) => {
    const own = PROGRAMS[slug].grade;
    return own === null || (grade !== "junior" && grade !== "senior") || own === grade;
  });

/** The name the two Momentums share: the menu's group, and a lane showing only one of them. */
export const MOMENTUM_LABEL = "Momentum";

/** The two Momentums, which the menu shows under one "Momentum" with Junior and Senior. */
export const MOMENTUM_PROGRAMS = [
  "junior-momentum",
  "senior-momentum",
] as const satisfies ProgramSlug[];

export const isMomentum = (slug: ProgramSlug) =>
  (MOMENTUM_PROGRAMS as readonly ProgramSlug[]).includes(slug);

/**
 * A program's name where the member's own program goes without saying, as on a
 * session's page ("Momentum 12회"): a member opens their grade's Momentum.
 */
export const programShortLabel = (slug: ProgramSlug) =>
  isMomentum(slug) ? MOMENTUM_LABEL : PROGRAMS[slug].label;

/**
 * A program's name on the Dashboard (its cards and calendar lanes), given the
 * programs it shows: a member who sees one Momentum, their grade's, has it as
 * Momentum; 활동 OB, who sees both, has Junior and Senior apart.
 */
export const dashboardLabel = (slug: ProgramSlug, programs: readonly ProgramSlug[]) =>
  isMomentum(slug) && programs.filter(isMomentum).length === 1
    ? MOMENTUM_LABEL
    : PROGRAMS[slug].label;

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
