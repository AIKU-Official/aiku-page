// The tracks a run is held in (Momentum's CV, NLP, RL) and which of them a page
// shows. A track is its id here, null for all of them. Pure, safe to import anywhere.

import type { ProgramSession, ProgramTrack } from "./types";

/** Every track, chosen on purpose, where a choice is written down: ?track=all. */
export const ALL_TRACKS = "all";

/** The talks a session has in one track. */
export const talksIn = (session: Pick<ProgramSession, "talks">, track: string) =>
  session.talks.filter((talk) => talk.track?.id === track);

/** The track written down as `label` ("CV", in any case), null for all; undefined when it names none. */
export function trackNamed(tracks: ProgramTrack[], label: string | null) {
  if (label === null) return undefined;
  if (label === ALL_TRACKS) return null;
  return tracks.find((track) => track.label.toLowerCase() === label.toLowerCase())?.id;
}
