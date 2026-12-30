// AIKU's calendar as a calendar app reads it (iCalendar, RFC 5545). Pure, safe
// to import anywhere.

import { addDays } from "@/lib/time/days";

import {
  dashboardLabel,
  dashboardPrograms,
  programOfKind,
  PROGRAMS,
  sessionHref,
} from "./programs";
import type { StudioEvent } from "./types";

/** Where a member's calendar is served, from the key in access.calendar_feeds. */
export const calendarPath = (key: string) => `/calendar/${key}.ics`;

export type CalendarEntry = {
  id: string;
  title: string;
  /** ISO dates: the first day, and the last for an entry over several days. */
  date: string;
  until: string | null;
  description: string;
  url: string | null;
};

/**
 * A member's calendar as their app is given it: what the Dashboard shows them, but for
 * public holidays, which calendar apps have of their own, with their talks marked.
 */
export function calendarEntries(
  events: readonly StudioEvent[],
  {
    grade,
    talks,
    origin,
  }: {
    grade: string;
    /** The titles of the talks they give, by session. */
    talks: ReadonlyMap<string, string>;
    /** The site's address, which an entry's link starts with. */
    origin: string;
  },
): CalendarEntry[] {
  const programs = dashboardPrograms(grade);
  return events
    .filter((event) => event.kind !== "holiday")
    .map((event) => {
      const program = programOfKind(event.kind);
      const mine = talks.get(event.id);
      const name = program ? `${dashboardLabel(program, programs)} ${event.title}` : event.title;
      return {
        id: event.id,
        title: mine === undefined ? name : `${name} (내 발표)`,
        date: event.date,
        until: event.until,
        description: [mine && `내 발표: ${mine}`, event.note].filter(Boolean).join("\n"),
        url:
          program && PROGRAMS[program].sessionPage
            ? `${origin}${sessionHref(program, event.id)}`
            : null,
      };
    });
}

const escapeText = (text: string) =>
  text
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/[;,]/g, (mark) => `\\${mark}`);

const encoder = new TextEncoder();

/** A line is at most 75 bytes; the rest goes on lines that start with a space. No character is cut in two. */
function fold(line: string): string {
  const lines: string[] = [];
  let current = "";
  let bytes = 0;
  for (const character of line) {
    const size = encoder.encode(character).length;
    if (bytes + size > 75) {
      lines.push(current);
      current = " ";
      bytes = 1;
    }
    current += character;
    bytes += size;
  }
  return [...lines, current].join("\r\n");
}

const day = (iso: string) => iso.replaceAll("-", "");

/** A calendar of whole-day entries. `now` is when it was made. */
export function buildCalendar(entries: CalendarEntry[], now: Date): string {
  const stamp = `${now.toISOString().slice(0, 19).replace(/[-:]/g, "")}Z`;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//AIKU//aiku.kr//KO",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:AIKU",
    "X-WR-TIMEZONE:Asia/Seoul",
    // How often to look again, for the apps that ask (Google decides by itself).
    "REFRESH-INTERVAL;VALUE=DURATION:PT6H",
    "X-PUBLISHED-TTL:PT6H",
    ...entries.flatMap((entry) => [
      "BEGIN:VEVENT",
      `UID:${entry.id}@aiku.kr`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${day(entry.date)}`,
      // The end is the day after the last one.
      `DTEND;VALUE=DATE:${day(addDays(entry.until ?? entry.date, 1))}`,
      `SUMMARY:${escapeText(entry.title)}`,
      ...(entry.description ? [`DESCRIPTION:${escapeText(entry.description)}`] : []),
      ...(entry.url ? [`URL:${entry.url}`] : []),
      // A whole-day entry says what is on, not that the day is taken.
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
  ];
  return `${lines.map(fold).join("\r\n")}\r\n`;
}
