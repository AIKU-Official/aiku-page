// The society's events under their official names, as the Activity page lists them.

/** What each official event is called in a calendar title; the first that matches is it. */
const EVENT_PROGRAMS = [
  { name: "JUNIORTHON", title: /juniorthon/i },
  // HAIKUTHON, the one held with HAI, too.
  { name: "AIKUTHON", title: /aikuthon/i },
  {
    name: "Networking Day",
    title: /networking day|homecoming|hayaku|invited talk|특강|\b(ot|mt)\b/i,
  },
] as const;

/**
 * The official event a calendar event belongs to ("9기 OT" is a Networking Day), or
 * null for what is only noted on the calendar, such as a conference's deadline.
 */
export const eventProgram = (title: string): string | null =>
  EVENT_PROGRAMS.find((program) => program.title.test(title))?.name ?? null;
