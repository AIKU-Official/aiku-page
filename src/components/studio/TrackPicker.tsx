import { filterChipClassName } from "@/components/ui/filter-chip";
import { ALL_TRACKS, talksIn } from "@/lib/studio/tracks";
import type { ProgramSession, ProgramTrack } from "@/lib/studio/types";

/** One track to choose, as the site's other filters look, with its full name on hover. */
export function TrackChip({
  track,
  count,
  chosen,
  onChoose,
}: {
  track: Pick<ProgramTrack, "label" | "name">;
  /** How many talks it has. */
  count?: number;
  chosen: boolean;
  onChoose: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={chosen}
      title={track.name}
      onClick={onChoose}
      className={filterChipClassName(chosen)}
    >
      {track.label}
      {count === undefined ? null : (
        <span className="font-medium text-muted tabular-nums">{count}</span>
      )}
    </button>
  );
}

/**
 * The choice of track at the top of a session page whose run has tracks: 전체
 * and each track, with how many talks it has this time. Nothing for a run
 * without tracks.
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
    ...session.tracks.map((row) => ({ ...row, count: talksIn(session, row.id).length })),
  ];
  return (
    <div role="group" aria-label="트랙" className="mb-8 flex flex-wrap gap-2 max-sm:mb-6">
      {options.map((option) => (
        <TrackChip
          key={option.id ?? ALL_TRACKS}
          track={option}
          count={option.count}
          chosen={track === option.id}
          onChoose={() => onChoose(option.id)}
        />
      ))}
    </div>
  );
}
