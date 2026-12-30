"use client";

import clsx from "clsx";
import { useState } from "react";

import { clearAttendance, saveAttendance } from "@/actions/attendance";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { GroupHeading } from "@/components/ui/GroupHeading";
import { StickyFooter } from "@/components/ui/StickyFooter";
import { ATTENDANCE_LABELS, ATTENDANCE_TONES } from "@/lib/activity/calendar";
import type { Deductions } from "@/lib/attendance/load";
import {
  byGeneration,
  countOf,
  type Mark,
  type Marks,
  openingMarks,
  type Sheet,
  signature,
  STATUSES,
  toggled,
} from "@/lib/attendance/sheet";

import { MemberTile } from "./MemberTile";
import { useDraft } from "./use-draft";

const NO_MARK: Mark = { status: null, reason: "" };

/**
 * The roll: everyone checked, unchecked as they do not answer, then saved. A
 * saved sheet is locked until 수정, so a stray tap changes nothing. What is not
 * saved yet is a draft of this tab (useDraft); 취소 throws it away. 초기화 checks
 * everyone again, and on a saved sheet deletes what was saved. Before the day
 * (`ahead`) it takes only the excuses known by then, which the roll starts from.
 */
export function AttendanceSheet({
  initial,
  ahead,
  deductions,
}: {
  initial: Sheet;
  ahead: boolean;
  deductions: Deductions;
}) {
  const [sheet, setSheet] = useState(initial);
  const [draft, setDraft] = useDraft(initial.session);
  const [busy, setBusy] = useState<"save" | "clear" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState<"clear" | "conflict" | null>(null);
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
  const editing = !sheet.taken || draft !== null;
  const changed = signature(marks) !== signature(opening);

  const change = (id: string, mark: Mark) => {
    setError(null);
    setDraft({
      base: draft?.base ?? signature(sheet.marks),
      marks: { ...marks, [id]: mark },
    });
  };

  const save = async (over = false) => {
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
      setAsking("conflict");
    } else {
      setSheet(result.data.sheet);
      setDraft(null);
    }
  };

  const clear = async () => {
    setAsking(null);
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

  return (
    <div className="relative isolate">
      <div className="grid gap-10 max-sm:gap-8">
        {byGeneration(sheet.members).map(({ generation, people }) => (
          <section key={generation} aria-labelledby={`generation-${generation}`}>
            <GroupHeading
              id={`generation-${generation}`}
              title={`${generation}기`}
              count={`${people.length}명`}
            />
            <div className="mt-5 grid grid-cols-[repeat(auto-fill,minmax(12.5rem,1fr))] gap-3 max-sm:mt-4 max-sm:grid-cols-2 max-sm:gap-2">
              {people.map((member) => (
                <MemberTile
                  key={member.id}
                  member={member}
                  mark={marks[member.id] ?? NO_MARK}
                  locked={!editing || busy !== null}
                  ahead={ahead}
                  deductions={deductions}
                  onToggle={() =>
                    change(
                      member.id,
                      toggled(
                        marks[member.id] ?? NO_MARK,
                        sheet.marks[member.id] ?? NO_MARK,
                        ahead,
                      ),
                    )
                  }
                  onMark={(mark) => change(member.id, mark)}
                />
              ))}
            </div>
          </section>
        ))}
      </div>

      <StickyFooter className="bottom-0 z-10 mt-8 grid gap-3 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {error ? <ErrorNotice>{error}</ErrorNotice> : null}
        <div className="flex items-center justify-between gap-x-6 gap-y-3 max-sm:flex-col max-sm:items-stretch">
          <Totals marks={marks} ahead={ahead} />
          <div className="flex gap-2 max-sm:*:flex-1">
            <Button
              variant="secondary"
              size="sm"
              disabled={busy !== null || !(saved || changed)}
              onClick={() => setAsking("clear")}
            >
              {busy === "clear" ? "초기화 중…" : "초기화"}
            </Button>
            {saved && draft ? (
              <Button
                variant="secondary"
                size="sm"
                disabled={busy !== null}
                onClick={() => {
                  setError(null);
                  setDraft(null);
                }}
              >
                취소
              </Button>
            ) : null}
            {editing ? (
              <Button
                size="sm"
                disabled={busy !== null || ((sheet.taken || ahead) && !changed)}
                onClick={() => void save()}
              >
                {busy === "save" ? "저장 중…" : "저장"}
              </Button>
            ) : (
              <Button
                size="sm"
                disabled={busy !== null}
                onClick={() => setDraft({ base: signature(sheet.marks), marks: sheet.marks })}
              >
                수정
              </Button>
            )}
          </div>
        </div>
      </StickyFooter>

      {asking === "clear" ? (
        <ConfirmDialog
          title={saved ? "저장된 출석부를 초기화하시겠습니까?" : "처음부터 다시 확인하시겠습니까?"}
          confirmLabel="초기화"
          tone="danger"
          onCancel={() => setAsking(null)}
          onConfirm={() => void clear()}
        >
          {saved
            ? "이 일정의 출결 기록이 모두 삭제되고, 활동 점수에도 반영됩니다. 복구는 루트만 할 수 있습니다."
            : `지금까지 표시한 내용이 삭제되고 모두 ${ahead ? "참석 예정" : "출석"}으로 돌아갑니다.`}
        </ConfirmDialog>
      ) : null}
      {asking === "conflict" && theirs ? (
        <ConfirmDialog
          title="다른 곳에서 먼저 저장된 출석부가 있습니다"
          confirmLabel="내 출석부로 저장"
          cancelLabel="저장된 출석부 보기"
          onCancel={() => {
            setAsking(null);
            setSheet(theirs);
            setDraft(null);
          }}
          onConfirm={() => {
            setAsking(null);
            void save(true);
          }}
        >
          {`저장된 출석부는 ${summary(theirs.marks, ahead)}, 내 출석부는 ${summary(marks, ahead)}입니다.`}
        </ConfirmDialog>
      ) : null}
    </div>
  );
}

/** "출석 35명"; before the day, when nobody is present yet, "인정결석과 인정 지각 2명". */
const summary = (marks: Marks, ahead: boolean) =>
  ahead
    ? `인정결석과 인정 지각 ${Object.keys(marks).length - countOf(marks, null)}명`
    : `출석 ${countOf(marks, "present")}명`;

/** "출석 35 / 38" ("참석 예정" before the day), then only the statuses somebody has. */
function Totals({ marks, ahead }: { marks: Marks; ahead: boolean }) {
  const unmarked = countOf(marks, null);
  return (
    <p
      aria-live="polite"
      className="flex flex-wrap items-center gap-x-4 gap-y-1 text-small font-medium text-body tabular-nums"
    >
      {ahead ? (
        <span className="inline-flex items-center gap-1.5">
          참석 예정 <span className="font-semibold text-ink">{unmarked}</span>
          <span className="text-muted">/ {Object.keys(marks).length}</span>
        </span>
      ) : null}
      {STATUSES.map((status) => {
        const count = countOf(marks, status);
        if (!count && (ahead || status !== "present")) return null;
        return (
          <span key={status} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className={clsx("size-2.5 rounded-[3px]", ATTENDANCE_TONES[status])}
            />
            {ATTENDANCE_LABELS[status]}
            <span className="font-semibold text-ink">{count}</span>
            {status === "present" ? (
              <span className="text-muted">/ {Object.keys(marks).length}</span>
            ) : null}
          </span>
        );
      })}
      {unmarked && !ahead ? <span className="text-muted">미기록 {unmarked}</span> : null}
    </p>
  );
}
