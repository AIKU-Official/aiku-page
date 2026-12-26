"use client";

import { useState, type FormEvent, type ReactNode } from "react";

import { Button } from "@/components/ui/Button";
import { CenterPeek } from "@/components/ui/CenterPeek";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ErrorNotice } from "@/components/ui/ErrorNotice";

/** What a save or a delete came to: null when it went through, else why not, in Korean. */
export type EditOutcome = string | null;

/**
 * The panel every editor of the site opens in: a title, its fields, 저장, and for
 * something that exists 삭제 at the right, asked once more with what goes with it.
 * A refused save shakes the panel and says why; one that went through folds it
 * away. Closing it with something touched and not saved asks first. The fields
 * are disabled by a <fieldset> while something runs.
 */
export function EditorPeek({
  title,
  about,
  width = "max-w-[640px]",
  onSave,
  remove,
  onClose,
  children,
}: {
  title: string;
  /** What is being edited, under the title: "12회 · 7월 30일 (목)". */
  about?: string;
  width?: string;
  onSave: () => Promise<EditOutcome>;
  remove?: {
    /** "이 회차를 삭제할까요?" */
    question: string;
    /** What else is deleted, asked of the database first (a dry run). */
    consequence: () => Promise<{ text: string } | { refused: string }>;
    run: () => Promise<EditOutcome>;
  };
  onClose: () => void;
  children: ReactNode;
}) {
  // Which action runs; its button says so and the rest wait.
  const [task, setTask] = useState<"save" | "ask" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [alarm, setAlarm] = useState(0);
  const [closing, setClosing] = useState(false);
  const [asking, setAsking] = useState<string | null>(null);
  // Something was typed, chosen or pressed in the fields.
  const [touched, setTouched] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const refuse = (message: string) => {
    setError(message);
    setAlarm((count) => count + 1);
  };
  const run = async (name: "save" | "remove", act: () => Promise<EditOutcome>) => {
    setTask(name);
    setError(null);
    const problem = await act();
    setTask(null);
    if (problem) refuse(problem);
    else setClosing(true);
  };
  const ask = async () => {
    if (!remove) return;
    setTask("ask");
    setError(null);
    const answer = await remove.consequence();
    setTask(null);
    if ("refused" in answer) refuse(answer.refused);
    else setAsking(answer.text);
  };

  return (
    <CenterPeek
      label={title}
      onClose={onClose}
      blend="focus"
      expandable={false}
      width={width}
      alarm={alarm}
      closing={closing}
      hold={() => {
        if (task) return true;
        if (touched) setLeaving(true);
        return touched;
      }}
      className="p-8 max-sm:p-5 max-sm:pt-14"
    >
      <form
        noValidate
        aria-label={title}
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          // A form in a panel opened from another form's panel is its own.
          event.stopPropagation();
          if (!task) void run("save", onSave);
        }}
        className="grid gap-5"
      >
        <div>
          <h2 className="text-heading font-bold text-ink">{title}</h2>
          {about ? (
            <p className="mt-1 text-small font-semibold text-body tabular-nums">{about}</p>
          ) : null}
        </div>
        <fieldset
          disabled={task !== null}
          onInput={() => setTouched(true)}
          onClick={(event) => {
            if ((event.target as Element).closest("button")) setTouched(true);
          }}
          className="grid min-w-0 grid-cols-1 gap-5"
        >
          {children}
        </fieldset>
        {/* Stays in sight at the bottom of a panel longer than the screen, what went wrong above the button.
            A little short of the panel's edges, where the ring of a refused save is drawn. */}
        <div className="sticky -bottom-8 z-5 -mx-[calc(2rem-3px)] -mb-[calc(2rem-3px)] grid gap-4 bg-surface px-[calc(2rem-3px)] pt-1 pb-[calc(2rem-3px)] max-sm:-bottom-5 max-sm:-mx-5 max-sm:-mb-5 max-sm:px-5 max-sm:pb-5">
          {error ? <ErrorNotice>{error}</ErrorNotice> : null}
          <div className="flex flex-wrap justify-between gap-2">
            <Button type="submit" size="sm" fullWidthOnMobile={false} disabled={task !== null}>
              {task === "save" ? "저장하는 중…" : "저장"}
            </Button>
            {remove ? (
              <Button
                variant="secondary"
                size="sm"
                fullWidthOnMobile={false}
                className="!text-danger"
                disabled={task !== null}
                onClick={() => void ask()}
              >
                {task === "remove" ? "삭제하는 중…" : "삭제"}
              </Button>
            ) : null}
          </div>
        </div>
      </form>
      {leaving ? (
        <ConfirmDialog
          title="저장하지 않고 닫을까요?"
          confirmLabel="닫기"
          tone="danger"
          onCancel={() => setLeaving(false)}
          onConfirm={() => {
            setLeaving(false);
            setClosing(true);
          }}
        >
          바꾼 내용이 사라집니다.
        </ConfirmDialog>
      ) : null}
      {asking !== null && remove ? (
        <ConfirmDialog
          title={remove.question}
          confirmLabel="삭제"
          tone="danger"
          onCancel={() => setAsking(null)}
          onConfirm={() => {
            setAsking(null);
            void run("remove", remove.run);
          }}
        >
          {asking}
        </ConfirmDialog>
      ) : null}
    </CenterPeek>
  );
}
