// The phone breakpoint, matching Tailwind's `max-sm:` (below 561px).
export const PHONE_QUERY = "(width < 561px)";

// From where the menu lies open in the header, the other side of Tailwind's `max-lg:`.
export const DESKTOP_QUERY = "(width >= 981px)";

export const isPhone = () => window.matchMedia(PHONE_QUERY).matches;
