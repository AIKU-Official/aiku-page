"use client";

import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { GroupHeading } from "@/components/ui/GroupHeading";
import { StickyFooter } from "@/components/ui/StickyFooter";
import { byGeneration, type Deductions, type Sheet, toggled } from "@/lib/attendance/sheet";

import { MemberTile } from "./MemberTile";
import { sheetSummary, SheetTotals } from "./SheetTotals";
import { NO_MARK, useSheet } from "./use-sheet";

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
  const { sheet, marks, saved, drafted, changed, busy, error, theirs, ...roll } = useSheet(
    initial,
    ahead,
  );
  const [asking, setAsking] = useState(false);
  const editing = !sheet.taken || drafted;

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
                    roll.change(
                      member.id,
                      toggled(
                        marks[member.id] ?? NO_MARK,
                        sheet.marks[member.id] ?? NO_MARK,
                        ahead,
                      ),
                    )
                  }
                  onMark={(mark) => roll.change(member.id, mark)}
                />
              ))}
            </div>
          </section>
        ))}
      </div>

      <StickyFooter className="bottom-0 z-10 mt-8 grid gap-3 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {error ? <ErrorNotice>{error}</ErrorNotice> : null}
        <div className="flex items-center justify-between gap-x-6 gap-y-3 max-sm:flex-col max-sm:items-stretch">
          <SheetTotals marks={marks} ahead={ahead} />
          <div className="flex gap-2 max-sm:*:flex-1">
            <Button
              variant="secondary"
              size="sm"
              disabled={busy !== null || !(saved || changed)}
              onClick={() => setAsking(true)}
            >
              {busy === "clear" ? "초기화 중…" : "초기화"}
            </Button>
            {saved && drafted ? (
              <Button variant="secondary" size="sm" disabled={busy !== null} onClick={roll.discard}>
                취소
              </Button>
            ) : null}
            {editing ? (
              <Button
                size="sm"
                disabled={busy !== null || ((sheet.taken || ahead) && !changed)}
                onClick={() => void roll.save()}
              >
                {busy === "save" ? "저장 중…" : "저장"}
              </Button>
            ) : (
              <Button size="sm" disabled={busy !== null} onClick={roll.unlock}>
                수정
              </Button>
            )}
          </div>
        </div>
      </StickyFooter>

      {asking ? (
        <ConfirmDialog
          title={saved ? "저장된 출석부를 초기화하시겠습니까?" : "처음부터 다시 확인하시겠습니까?"}
          confirmLabel="초기화"
          tone="danger"
          onCancel={() => setAsking(false)}
          onConfirm={() => {
            setAsking(false);
            void roll.clear();
          }}
        >
          {saved
            ? "이 일정의 출결 기록이 모두 삭제되고, 활동 점수에도 반영됩니다. 복구는 루트만 할 수 있습니다."
            : `지금까지 표시한 내용이 삭제되고 모두 ${ahead ? "참석 예정" : "출석"}으로 돌아갑니다.`}
        </ConfirmDialog>
      ) : null}
      {theirs ? (
        <ConfirmDialog
          title="다른 곳에서 먼저 저장된 출석부가 있습니다"
          confirmLabel="내 출석부로 저장"
          cancelLabel="저장된 출석부 보기"
          onCancel={roll.takeTheirs}
          onConfirm={() => void roll.save(true)}
        >
          {`저장된 출석부는 ${sheetSummary(theirs.marks, ahead)}, 내 출석부는 ${sheetSummary(marks, ahead)}입니다.`}
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
