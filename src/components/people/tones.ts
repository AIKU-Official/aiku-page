import { highestTitle } from "@/lib/members/positions";
import type { MemberGrade } from "@/lib/members/types";

// Pastel tag colours. Literal class names so Tailwind can see them.

export const gradeToneClassName: Record<MemberGrade, string> = {
  junior: "bg-sprout-100 text-sprout-800",
  senior: "bg-sky-100 text-sky-800",
  ob: "bg-sand-100 text-sand-800",
};

/**
 * The grade filter tiles on Members: a faint diagonal wash in the grade's hue,
 * the same wash as the program cards and officers' cards. The selected tile
 * has a deeper wash and a border in its hue; "전체" washes in neutral grey.
 */
export const gradeTileClassName: Record<MemberGrade | "all", { rest: string; selected: string }> = {
  all: {
    rest: "border-ink/8 bg-linear-to-bl from-surface-soft to-surface to-70% hover:border-line-strong",
    selected: "border-line-strong bg-linear-to-bl from-line/70 to-surface to-90%",
  },
  junior: {
    rest: "border-sprout-800/10 bg-linear-to-bl from-sprout-100/60 to-surface to-70% hover:border-sprout-500/40",
    selected: "border-sprout-500/55 bg-linear-to-bl from-sprout-100 to-surface to-90%",
  },
  senior: {
    rest: "border-sky-800/10 bg-linear-to-bl from-sky-100/60 to-surface to-70% hover:border-sky-800/30",
    selected: "border-sky-800/40 bg-linear-to-bl from-sky-100 to-surface to-90%",
  },
  ob: {
    rest: "border-sand-800/10 bg-linear-to-bl from-sand-100/80 to-surface to-70% hover:border-sand-800/30",
    selected: "border-sand-800/40 bg-linear-to-bl from-sand-100 to-surface to-90%",
  },
};

/** Solid dot in the grade's hue, for places where a full tag would be too heavy. */
export const gradeDotClassName: Record<MemberGrade, string> = {
  junior: "bg-sprout-500",
  senior: "bg-sky-800",
  ob: "bg-sand-800",
};

/** The titles worn as a pill are coloured by role: 부회장 silver, 회장 amber, also for one who was both. */
export function positionToneClassName(position: string): string {
  return highestTitle(position) === "부회장"
    ? "bg-silver-100 text-silver-800"
    : "bg-amber-100 text-amber-800";
}

/** A faint diagonal wash for the cards of officers, like the one on prize-winning projects. */
export function positionCardClassName(position: string): string | null {
  switch (highestTitle(position)) {
    case "회장":
      return "border-amber-800/10 bg-linear-to-bl from-amber-100/45 to-surface to-70%";
    case "부회장":
      return "border-silver-800/10 bg-linear-to-bl from-silver-100/55 to-surface to-70%";
    default:
      return null;
  }
}

/** Border of a clickable card on hover and focus: gold or silver for officers, green otherwise. */
export function cardHoverBorderClassName(position: string): string {
  switch (highestTitle(position)) {
    case "회장":
      return "hover:border-amber-800/40 focus-within:border-amber-800/40";
    case "부회장":
      return "hover:border-silver-800/45 focus-within:border-silver-800/45";
    default:
      return "hover:border-green-200 focus-within:border-green-200";
  }
}
