"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

import { filterChipClassName } from "@/components/ui/filter-chip";
import type { ProgramSession } from "@/lib/studio/load-sessions";
import type { ProgramSlug } from "@/lib/studio/programs";

/** ?track=all: every track, chosen on purpose. */
const ALL = "all";

const storageKey = (slug: ProgramSlug, season: string) => `aiku.track.${slug}.${season}`;

/** The track of the run named `label` ("CV", any case), null for all; undefined when it names none. */
function trackNamed(session: ProgramSession, label: string | null) {
  if (label === null) return undefined;
  if (label === ALL) return null;
  return session.tracks.find((track) => track.label.toLowerCase() === label.toLowerCase())?.id;
}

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
      session,
      window.localStorage.getItem(storageKey(slug, session.season)),
    );
    if (stored !== undefined) return stored;
    return session.talks.find((talk) => talk.mine && talk.track)?.track?.id ?? null;
  });
  const asked = inAddress ? trackNamed(session, params.get("track")) : picked;
  const chosen = asked === undefined ? fallback : asked;

  const choose = (id: string | null) => {
    const label = session.tracks.find((track) => track.id === id)?.label ?? ALL;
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

/**
 * The choice of track at the top of a session page whose run has tracks: 전체
 * and each track, with how many talks it has this time, as the site's other
 * filters look. Nothing for a run without tracks.
 */
export function TrackPicker({
  session,
  track,
  onChoose,
}: {
  session: ProgramSession;
  track: string | null;
  onChoose: (id: string | null) => void;
}) {
  if (!session.tracks.length) return null;
  const options = [
    { id: null, label: "전체", name: "모든 트랙", count: session.talks.length },
    ...session.tracks.map((row) => ({
      ...row,
      count: session.talks.filter((talk) => talk.track?.id === row.id).length,
    })),
  ];
  return (
    <div role="group" aria-label="트랙" className="mb-8 flex flex-wrap gap-2 max-sm:mb-6">
      {options.map((option) => (
        <button
          key={option.id ?? ALL}
          type="button"
          aria-pressed={track === option.id}
          title={option.name}
          onClick={() => onChoose(option.id)}
          className={filterChipClassName(track === option.id)}
        >
          {option.label}
          <span className="font-medium text-muted tabular-nums">{option.count}</span>
        </button>
      ))}
    </div>
  );
}
