"use client";

import { useState } from "react";

import { EditorPeek } from "@/components/edit/EditorPeek";
import { useRosterOperations } from "@/components/edit/use-roster-operations";
import { Checkbox } from "@/components/ui/fields";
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
  // A first save decides the step even where it only agrees with what was suggested.
  const unchanged = decided && candidates.every(({ id, stays }) => stays === chosen.has(id));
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
      onSave={() =>
        save(
          unchanged ? [] : [{ name: "transition.active_ob_set", args: { members: [...chosen] } }],
        )
      }
      onClose={onClose}
    >
      <p className="text-small text-pretty text-muted">
        활동 OB로 지정할 시니어를 선택해 주세요.{" "}
        {days.season_start_day
          ? `시즌 시작일인 ${formatDay(days.season_start_day)}에`
          : "시즌 시작일에"}{" "}
        선택한 학회원은 활동 OB, 나머지 학회원은 OB로 자동 변경됩니다. OB의 권한은 외부로 변경되어
        Dashboard를 이용할 수 없습니다.
      </p>
      <ul
        aria-label="시니어"
        className="grid grid-cols-2 gap-x-8 border-t border-soft-line max-sm:grid-cols-1"
      >
        {candidates.map(({ id, name, position }) => (
          <li key={id} className="border-b border-soft-line">
            <label className="flex min-h-11 cursor-pointer items-center gap-3">
              <Checkbox checked={chosen.has(id)} onChange={() => toggle(id)} />
              <span className="font-semibold text-ink">{name}</span>
              {position ? <span className="text-small text-muted">{position}</span> : null}
            </label>
          </li>
        ))}
      </ul>
    </EditorPeek>
  );
}
