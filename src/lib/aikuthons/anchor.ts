/**
 * The id of an event's card on /aikuthon ("aikuthon-13"), which profiles link
 * to. A joint event without an edition number goes by its row id.
 */
export const aikuthonAnchor = (event: { edition: number | null; id: string }): string =>
  `aikuthon-${event.edition ?? event.id}`;
