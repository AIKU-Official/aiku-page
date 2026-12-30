// The phone breakpoint, matching Tailwind's `max-sm:` (below 561px).
export const PHONE_QUERY = "(width < 561px)";

export const isPhone = () => window.matchMedia(PHONE_QUERY).matches;
