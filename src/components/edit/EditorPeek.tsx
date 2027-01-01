"use client";

import { type FormEvent, type ReactNode, useState } from "react";

import { Button } from "@/components/ui/Button";
import { CenterPeek } from "@/components/ui/CenterPeek";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { StickyFooter } from "@/components/ui/StickyFooter";
import { OFFLINE } from "@/lib/result";

import { UnsavedDialog } from "./UnsavedDialog";

/**
 * What a save or a delete came to: null when it went through, else why not, in Korean.
 * A `warning` is about something allowed but out of the ordinary: nothing was saved yet,
 * and pressing the button once more goes ahead.
 */
export type EditOutcome = string | null | { warning: string };

/** What is asked before an action runs. */
export type Question = {
  /** "이 회차를 삭제하시겠습니까?" */
  question: string;
  /** What its button says, when not the word of the button that asked. */
  action?: string;
  /** What comes of it (what else is deleted), asked of the database first (a dry run). */
  consequence: () => Promise<{ text: string } | { refused: string } | { warning: string }>;
};

/** How the thing an editor is open on is deleted; useOperations makes one from an operation. */
export type Removal = Question & { run: () => Promise<EditOutcome> };

/** Something done to all the fields at once, beside 저장: nothing is saved by it. */
export type FieldsAction = {
  label: string;
  /** It takes away what was entered: in red, as 삭제 is. */
  danger?: boolean;
  disabled?: boolean;
  run: () => void;
};

/**
 * The panel every editor of the site opens in: a title, its fields, 저장, and for
 * something that exists 삭제 at the right, asked once more with what goes with it
 * (as a save with `confirm` is).
 * A refused save, and one that is warned about, shakes the panel and says why; one that
 * went through folds it away. Closing it with something touched and not saved asks first.
 * While something runs and while the panel folds away, the fields are disabled by a
 * <fieldset> and nothing else can be started.
 */
export function EditorPeek({
  title,
  about,
  width = "max-w-[640px]",
  tall,
  words = {},
  onSave,
  confirm,
  actions = [],
  remove,
  onClose,
  children,
}: {
  title: string;
  /** What is being edited, under the title: "12회 · 7월 30일 (목)". */
  about?: string;
  width?: string;
  /** As CenterPeek's: for an editor that loads what it edits. */
  tall?: boolean;
  /** What the two buttons are called where they are not 저장 and 삭제: 승인, 거절. */
  words?: { save?: string; remove?: string };
  onSave: () => Promise<EditOutcome>;
  /** For a save that cannot be taken back: asked before onSave runs. */
  confirm?: Question;
  /** At the right of the bar, before 삭제. */
  actions?: readonly FieldsAction[];
  remove?: Removal;
  onClose: () => void;
  children: ReactNode;
}) {
  const { save: saveWord = "저장", remove: removeWord = "삭제" } = words;
  // Which action runs; its button says so and the rest wait.
  const [task, setTask] = useState<"save" | "ask" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [alarm, setAlarm] = useState(0);
  // What is said is a warning: the button goes ahead unless something is changed first.
  const [warned, setWarned] = useState(false);
  const [closing, setClosing] = useState(false);
  const [asking, setAsking] = useState<{ what: "save" | "remove"; text: string } | null>(null);
  // Something was typed, chosen or pressed in the fields.
  const [touched, setTouched] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const busy = task !== null || closing;

  const refuse = (problem: string | { warning: string }) => {
    setWarned(typeof problem !== "string");
    setError(typeof problem === "string" ? problem : problem.warning);
    setAlarm((count) => count + 1);
  };
  const touch = () => {
    setTouched(true);
    if (!warned) return;
    setWarned(false);
    setError(null);
  };
  const run = async (name: "save" | "remove", act: () => Promise<EditOutcome>) => {
    setTask(name);
    setError(null);
    // Whatever goes wrong, the panel must not be left waiting: it cannot be closed then.
    const problem = await act().catch((): EditOutcome => OFFLINE);
    setTask(null);
    if (problem) refuse(problem);
    else setClosing(true);
  };
  const ask = async (what: "save" | "remove", { consequence }: Question) => {
    setTask("ask");
    setError(null);
    const answer = await consequence().catch(() => ({ refused: OFFLINE }));
    setTask(null);
    if ("refused" in answer) refuse(answer.refused);
    else if ("warning" in answer) refuse(answer);
    else setAsking({ what, text: answer.text });
  };
  const asked = asking?.what === "save" ? confirm : remove;

  return (
    <CenterPeek
      label={title}
      onClose={onClose}
      blend="focus"
      expandable={false}
      width={width}
      tall={tall}
      alarm={alarm}
      closing={closing}
      hold={() => {
        if (task) return true;
        if (touched) setLeaving(true);
        return touched;
      }}
      className="p-8 max-sm:p-5"
    >
      <form
        noValidate
        aria-label={title}
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          // A form in a panel opened from another form's panel is its own.
          event.stopPropagation();
          if (busy) return;
          void (confirm ? ask("save", confirm) : run("save", onSave));
        }}
        className="relative grid gap-5"
      >
        <div>
          <h2 className="text-heading font-bold text-ink">{title}</h2>
          {about ? (
            <p className="mt-1 text-small font-semibold text-body tabular-nums">{about}</p>
          ) : null}
        </div>
        <fieldset
          disabled={busy}
          onInput={touch}
          onDrop={touch}
          // What takes the last pill away without anything typed.
          onKeyDown={(event) => event.key === "Backspace" && touch()}
          onClick={(event) => {
            // Not a button that only shows something else (another month).
            const button = (event.target as Element).closest("button");
            if (button && !button.closest("[data-looks]")) touch();
          }}
          className="grid min-w-0 grid-cols-1 gap-5"
        >
          {children}
        </fieldset>
        {/* Stays in sight at the bottom of a panel longer than the screen, what went wrong above the button.
            A little short of the panel's edges, where the ring of a refused save is drawn. */}
        <StickyFooter
          endClassName="-bottom-[calc(2rem-3px)] max-sm:-bottom-5"
          className="-bottom-8 z-5 -mx-[calc(2rem-3px)] -mb-[calc(2rem-3px)] grid gap-4 px-[calc(2rem-3px)] pt-1 pb-[calc(2rem-3px)] max-sm:-bottom-5 max-sm:-mx-5 max-sm:-mb-5 max-sm:px-5 max-sm:pb-5"
        >
          {error ? <ErrorNotice className="whitespace-pre-line">{error}</ErrorNotice> : null}
          <div className="flex flex-wrap justify-between gap-2">
            <Button type="submit" size="sm" fullWidthOnMobile={false} disabled={busy}>
              {task === "save" ? `${saveWord} 중…` : warned ? `그래도 ${saveWord}` : saveWord}
            </Button>
            <div className="flex flex-wrap gap-2">
              {actions.map(({ label, danger, disabled, run: act }) => (
                <Button
                  key={label}
                  variant="secondary"
                  size="sm"
                  fullWidthOnMobile={false}
                  className={danger ? "!text-danger" : undefined}
                  disabled={busy || disabled}
                  onClick={() => {
                    touch();
                    act();
                  }}
                >
                  {label}
                </Button>
              ))}
              {remove ? (
                <Button
                  variant="secondary"
                  size="sm"
                  fullWidthOnMobile={false}
                  className="!text-danger"
                  disabled={busy}
                  onClick={() => void ask("remove", remove)}
                >
                  {task === "remove" ? `${removeWord} 중…` : removeWord}
                </Button>
              ) : null}
            </div>
          </div>
        </StickyFooter>
      </form>
      {leaving ? (
        <UnsavedDialog
          leave="닫기"
          onStay={() => setLeaving(false)}
          onLeave={() => {
            setLeaving(false);
            setClosing(true);
          }}
        />
      ) : null}
      {asking && asked ? (
        <ConfirmDialog
          title={asked.question}
          confirmLabel={asked.action ?? (asking.what === "save" ? saveWord : removeWord)}
          tone="danger"
          onCancel={() => setAsking(null)}
          onConfirm={() => {
            setAsking(null);
            if (asking.what === "save") void run("save", onSave);
            else if (remove) void run("remove", remove.run);
          }}
        >
          {asking.text}
        </ConfirmDialog>
      ) : null}
    </CenterPeek>
  );
}
