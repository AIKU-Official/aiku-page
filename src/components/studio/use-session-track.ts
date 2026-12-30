import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

import type { ProgramSlug } from "@/lib/studio/programs";
import { ALL_TRACKS, trackNamed } from "@/lib/studio/tracks";
import type { ProgramSession } from "@/lib/studio/types";

const storageKey = (slug: ProgramSlug, season: string) => `aiku.track.${slug}.${season}`;

/**
 * The track whose talks a session page shows (its id; null for all), and the
 * way to choose another. The choice is in the address (?track=CV), so a link
 * or the back button keeps it, and is remembered on this device for the
 * season, so the next session opens at the same track. Without either, the
 * member's own talk's track, else every track. A session opened over the list
 * (`inAddress` false) leaves the list's address alone and keeps the choice itself.
 */
export function useSessionTrack(
  slug: ProgramSlug,
  session: ProgramSession,
  inAddress = true,
): [string | null, (id: string | null) => void] {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  // The choice made here, where the address does not keep it.
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  // Read once: the page renders only in the browser, after the session loads.
  const [fallback] = useState(() => {
    const stored = trackNamed(
      session.tracks,
      window.localStorage.getItem(storageKey(slug, session.season)),
    );
    if (stored !== undefined) return stored;
    return session.talks.find((talk) => talk.mine && talk.track)?.track?.id ?? null;
  });
  const asked = inAddress ? trackNamed(session.tracks, params.get("track")) : picked;
  const chosen = asked === undefined ? fallback : asked;

  const choose = (id: string | null) => {
    const label = session.tracks.find((track) => track.id === id)?.label ?? ALL_TRACKS;
    window.localStorage.setItem(storageKey(slug, session.season), label);
    if (!inAddress) {
      setPicked(id);
      return;
    }
    const next = new URLSearchParams(params);
    next.set("track", label);
    router.replace(`${pathname}?${next}`, { scroll: false });
  };
  return [chosen, choose];
}
