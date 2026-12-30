"use client";

import { useState } from "react";

import { getMyTodos, getProgramSession } from "@/actions/studio";
import { RoundButton } from "@/components/studio/RoundButton";
import { useTalkUpload } from "@/components/studio/TalkUpload";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { UploadIcon } from "@/components/ui/icons";
import { Pill } from "@/components/ui/Pill";
import { formatDay } from "@/lib/activity/calendar";
import { currentAccessToken } from "@/lib/auth/signed-in-data";
import type { StudioEvent } from "@/lib/studio/load-events";
import type { ProgramSession } from "@/lib/studio/load-sessions";
import {
  dashboardLabel,
  isNetworking,
  NETWORKING_TONE,
  OTHERS_TONE,
  programOfKind,
  PROGRAMS,
  sessionHref,
  type ProgramSlug,
} from "@/lib/studio/programs";
import { dayDistance } from "@/lib/studio/timeline";
import type { Todo } from "@/lib/studio/todos";

const todoKey = (todo: Todo) => `${todo.type}-${todo.type === "slides" ? todo.talk : todo.session}`;

/**
 * What the member has to do now, at the top of the Dashboard: slides for a
 * coming talk of theirs, and the sessions of the coming week. Each has the button that does it: 업로드 opens
 * the presenter's form right here and the list is read again once it saves.
 */
export function TodoList({
  initial,
  events,
  programs,
  today,
}: {
  initial: Todo[];
  /** The calendar below, which a thing to do has its colour from. */
  events: StudioEvent[];
  programs: readonly ProgramSlug[];
  today: string;
}) {
  const [todos, setTodos] = useState(initial);
  const [session, setSession] = useState<ProgramSession | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [error, setError] = useState("");

  const { openForm, form } = useTalkUpload(session ? [session] : [], (changed) => {
    setSession(changed);
    void (async () => {
      const result = await getMyTodos(await currentAccessToken());
      if (result.ok) setTodos(result.data);
      else setError(result.message);
    })();
  });

  const upload = async (slug: ProgramSlug, sessionId: string, talk: string) => {
    setOpening(talk);
    setError("");
    const result = await getProgramSession(await currentAccessToken(), slug, sessionId);
    setOpening(null);
    if (!result.ok) return setError(result.message);
    setSession(result.data);
    openForm(talk);
  };

  return (
    <section className="grid gap-4" aria-labelledby="studio-todo">
      <h2 id="studio-todo" className="flex items-baseline gap-2 text-heading text-ink">
        TODO
        {todos.length > 0 && (
          <span className="font-semibold text-body text-muted tabular-nums">{todos.length}</span>
        )}
      </h2>
      {error && <ErrorNotice>{error}</ErrorNotice>}
      {todos.length === 0 ? (
        <p className="rounded-card border border-line bg-surface px-5 py-4 text-small text-muted max-sm:px-4">
          현재 할 일이 없습니다.
        </p>
      ) : (
        <ul className="divide-y divide-line rounded-card border border-line bg-surface">
          {todos.map((todo) => {
            const program = programOfKind(todo.kind);
            const page =
              program && PROGRAMS[program].sessionPage ? sessionHref(program, todo.session) : null;
            const what = todo.type === "slides" ? `${todo.title} 발표자료 업로드` : todo.title;
            return (
              <li
                key={todoKey(todo)}
                className="flex items-center gap-3 px-5 py-3.5 max-sm:px-4 max-sm:py-3"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3 max-sm:flex-col max-sm:items-start max-sm:gap-1.5">
                  {/* Wide enough for the longest name, so what to do starts at one line. */}
                  <span className="min-w-36 max-sm:min-w-0">
                    <Pill
                      className="border font-semibold"
                      tone={
                        program
                          ? PROGRAMS[program].tone.chip
                          : events.some((event) => event.id === todo.session && isNetworking(event))
                            ? NETWORKING_TONE.chip
                            : OTHERS_TONE.chip
                      }
                    >
                      {program ? dashboardLabel(program, programs) : todo.kind_label}
                    </Pill>
                  </span>
                  <span className="min-w-0 font-semibold text-ink max-sm:text-small">{what}</span>
                  <span className="text-small text-muted sm:ml-auto">
                    {formatDay(todo.date)} · {dayDistance(todo.date, today)}
                  </span>
                </div>
                {/* The buttons share a width, so the dates end at one line too. */}
                <span className="flex w-24 shrink-0 justify-end">
                  {todo.type === "slides" && program ? (
                    <RoundButton
                      onClick={() => void upload(program, todo.session, todo.talk)}
                      disabled={opening !== null}
                    >
                      <UploadIcon className="size-4" />
                      {opening === todo.talk ? "여는 중…" : "업로드"}
                    </RoundButton>
                  ) : page ? (
                    <RoundButton href={page}>보기</RoundButton>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {form}
    </section>
  );
}
