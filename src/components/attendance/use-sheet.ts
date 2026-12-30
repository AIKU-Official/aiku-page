"use client";

import { useState } from "react";

import { clearAttendance, saveAttendance } from "@/actions/attendance";
import { type Mark, type Marks, openingMarks, type Sheet, signature } from "@/lib/attendance/sheet";

import { useDraft } from "./use-draft";

export const NO_MARK: Mark = { status: null, reason: "" };

/**
 * One session's sheet and what is done with it: marks are a draft of this tab until they
 * are saved (useDraft), a saved sheet takes them only after `unlock`, and a sheet that
 * somebody else saved meanwhile is asked about (`theirs`) and never overwritten silently.
 */
export function useSheet(initial: Sheet, ahead: boolean) {
  const [sheet, setSheet] = useState(initial);
  const [draft, setDraft] = useDraft(initial.session);
  const [busy, setBusy] = useState<"save" | "clear" | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Somebody else's sheet, saved while this one was filled in. */
  const [theirs, setTheirs] = useState<Sheet | null>(null);

  const opening = openingMarks(sheet, ahead);
  /** Something is saved: the roll, or excuses entered ahead of it. */
  const saved = sheet.taken || (ahead && signature(sheet.marks) !== "");
  // Everyone now on the sheet, with the draft's marks where it has them. One left
  // unmarked in a draft from before the day is checked like the rest on the day.
  const marks: Marks = draft
    ? Object.fromEntries(
        sheet.members.map(({ id }) => {
          const drafted = draft.marks[id];
          return [id, (drafted?.status || ahead ? drafted : null) ?? opening[id] ?? NO_MARK];
        }),
      )
    : opening;

  const change = (id: string, mark: Mark) => {
    setError(null);
    setDraft({
      base: draft?.base ?? signature(sheet.marks),
      marks: { ...marks, [id]: mark },
    });
  };

  const unlock = () => setDraft({ base: signature(sheet.marks), marks: sheet.marks });

  const discard = () => {
    setError(null);
    setDraft(null);
  };

  /** `over`: whatever somebody else has saved, too. */
  const save = async (over = false) => {
    setTheirs(null);
    setBusy("save");
    setError(null);
    const result = await saveAttendance({
      session: sheet.session,
      marks,
      base: over ? null : (draft?.base ?? signature(sheet.marks)),
    }).catch(() => null);
    setBusy(null);
    if (!result?.ok) {
      setError(
        result?.message ?? "저장하지 못했습니다. 인터넷 연결을 확인하고 다시 저장해 주세요.",
      );
    } else if (result.data.conflict) {
      setTheirs(result.data.sheet);
    } else {
      setSheet(result.data.sheet);
      setDraft(null);
    }
  };

  /** Leaves this tab's marks for the sheet somebody else saved. */
  const takeTheirs = () => {
    if (!theirs) return;
    setTheirs(null);
    setSheet(theirs);
    setDraft(null);
  };

  /** Everyone as at the opening; what was saved is deleted. */
  const clear = async () => {
    if (!saved) {
      setDraft(null);
      return;
    }
    setBusy("clear");
    setError(null);
    const result = await clearAttendance(sheet.session).catch(() => null);
    setBusy(null);
    if (result?.ok) {
      setSheet(result.data);
      setDraft(null);
    } else {
      setError(result?.message ?? "초기화하지 못했습니다. 잠시 후 다시 시도해 주세요.");
    }
  };

  return {
    sheet,
    marks,
    saved,
    drafted: draft !== null,
    changed: signature(marks) !== signature(opening),
    busy,
    error,
    theirs,
    change,
    unlock,
    discard,
    save,
    takeTheirs,
    clear,
  };
}
