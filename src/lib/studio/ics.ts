// AIKU's calendar as a calendar app reads it (iCalendar, RFC 5545). Pure, safe
// to import anywhere.

import { addDays } from "@/lib/studio/timeline";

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
