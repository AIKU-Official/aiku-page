"use client";

import { useState } from "react";

import { EditorPeek } from "@/components/edit/EditorPeek";
import { useRosterOperations } from "@/components/edit/use-roster-operations";
import { filterChipClassName } from "@/components/ui/filter-chip";
import type { Transition } from "@/lib/manage/transition";
import { formatDay } from "@/lib/time/days";

/**
 * Which 시니어 stay as 활동 OB when the next season starts; the rest become OB
 * (transition.active_ob_set). Opens, the first time, with those who are to hold a position in
 * the next generation.
 */
export function ActiveObEditor({
  transition: { active_ob, steps, days },
  onSaved,
  onClose,
}: {
  transition: Transition;
  onSaved: () => void;
  onClose: () => void;
}) {
  const { candidates } = active_ob;
  const decided = steps.some(({ code, state }) => code === "active_ob" && state === "done");
  const [chosen, setChosen] = useState(
    () =>
      new Set(candidates.filter((one) => (decided ? one.stays : one.position)).map(({ id }) => id)),
  );
  const { save } = useRosterOperations(onSaved);
  const toggle = (id: string) =>
    setChosen((now) => {
      const next = new Set(now);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <EditorPeek
      title="활동 OB 지정"
      about={`활동 OB ${chosen.size}명 · OB ${candidates.length - chosen.size}명`}
      onSave={() => save([{ name: "transition.active_ob_set", args: { members: [...chosen] } }])}
      onClose={onClose}
    >
      <p className="text-small text-pretty text-muted">
        활동 OB로 지정할 시니어를 선택해 주세요.{" "}
        {days.season_start_day
          ? `시즌 시작일인 ${formatDay(days.season_start_day)}에`
          : "시즌 시작일에"}{" "}
        선택한 회원은 활동 OB, 나머지 회원은 OB로 자동 변경됩니다. OB의 권한은 외부로 변경되어
        Dashboard를 이용할 수 없습니다.
      </p>
      <div role="group" aria-label="시니어" className="flex flex-wrap gap-2">
        {candidates.map(({ id, name, position }) => (
          <button
            key={id}
            type="button"
            aria-pressed={chosen.has(id)}
            onClick={() => toggle(id)}
            className={filterChipClassName(chosen.has(id))}
          >
            {name}
            {position ? <span className="text-label text-muted">{position}</span> : null}
          </button>
        ))}
      </div>
    </EditorPeek>
  );
}
