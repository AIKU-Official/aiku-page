import { useEffect, useState } from "react";

import type { EditOutcome } from "@/components/edit/EditorPeek";
import { NOT_READ } from "@/components/edit/use-edit-form";
import { useOperations } from "@/components/edit/use-operations";
import { PROGRAMS, type ProgramSlug } from "@/lib/studio/programs";
import { type DraftRow, draftRows, nextRow } from "@/lib/studio/schedule-draft";
import { getSchedule, loadKinds, type Schedule } from "@/lib/studio/session-edits";
import {
  goesWithSessions,
  scheduleProblem,
  scheduleSteps,
  type SessionsRemoval,
  stillWithoutTalk,
} from "@/lib/studio/session-form";
import { draftKeywords, keywordDraft } from "@/lib/ui/keywords";

export const TRACK_LIMITS = { max: 8, length: 40 };

/**
 * The state of ScheduleEditor: a season's schedule as it was opened (`stored`), which a save
 * is compared with, and its rows and tracks as they are now. A session taken off is only
 * marked until the save, once what goes with it was told and agreed to (`asking`).
 */
export function useScheduleDraft(slug: ProgramSlug, season: string, onSaved: () => Promise<void>) {
  const { kind, grade } = PROGRAMS[slug];
  const [stored, setStored] = useState<Schedule | null>(null);
  const [rows, setRows] = useState<DraftRow[]>([]);
  const [tracks, setTracks] = useState(() => keywordDraft([]));
  // Whether its runs may be held in tracks (session_kinds.has_tracks).
  const [tracked, setTracked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState<{ number: number; text: string } | null>(null);
  const { save: run, removal } = useOperations(onSaved);

  useEffect(() => {
    let cancelled = false;
    const kinds = loadKinds().catch(() => null);
    void Promise.all([getSchedule(kind, season), kinds]).then(([result, all]) => {
      if (cancelled) return;
      if (!result.ok) return setError(result.message);
      if (!all) return setError(NOT_READ);
      setTracked(all.some((row) => row.code === kind && row.has_tracks));
      setStored(result.data);
      setRows(draftRows(result.data));
      setTracks(keywordDraft(result.data.tracks));
    });
    return () => {
      cancelled = true;
    };
  }, [kind, season]);

  const change = (number: number, next: Partial<DraftRow>) =>
    setRows((all) => all.map((row) => (row.number === number ? { ...row, ...next } : row)));

  const askRemoval = async (row: DraftRow) => {
    setError(null);
    // One added here and not saved yet is only taken off the table.
    if (!stored?.rows.some((old) => old.number === row.number)) {
      return setRows((all) => all.filter((other) => other !== row));
    }
    const plan = await removal<SessionsRemoval>({
      question: `${row.number}회를 삭제하시겠습니까?`,
      step: { name: "sessions.remove", args: { season, kind, numbers: [row.number] } },
      consequence: goesWithSessions,
    }).consequence();
    if ("text" in plan) setAsking({ number: row.number, text: plan.text });
    else setError("refused" in plan ? plan.refused : plan.warning);
  };

  const save = async (): Promise<EditOutcome> => {
    if (!stored) return "일정표를 아직 불러오지 못했습니다.";
    setError(null);
    const labels = draftKeywords(tracks, TRACK_LIMITS);
    setTracks(keywordDraft(labels));
    return (
      scheduleProblem(stored, rows, labels) ??
      run(scheduleSteps({ season, kind }, stored, rows, labels))
    );
  };

  return {
    loaded: stored !== null,
    error,
    rows,
    change,
    add: () => setRows((all) => [...all, nextRow(all)]),
    tracked,
    tracks,
    setTracks,
    askRemoval,
    asking,
    /** Answers it: the session is marked to be deleted, or stays. */
    answer: (yes: boolean) => {
      if (asking && yes) change(asking.number, { gone: true });
      setAsking(null);
    },
    /** Those who give no talk in the season as the rows now stand, by grade. */
    waiting: stored ? stillWithoutTalk(stored, rows, grade) : [],
    save,
  };
}
