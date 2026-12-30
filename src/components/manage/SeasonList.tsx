"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Checkbox } from "@/components/admin/ui";
import { EditorPeek, type EditOutcome } from "@/components/edit/EditorPeek";
import { ManageButton } from "@/components/edit/ManageButton";
import { ManageHead } from "@/components/manage/ManageHead";
import { Pill } from "@/components/ui/Pill";
import { formatDay } from "@/lib/activity/calendar";
import { runOp, useCan } from "@/lib/ops/client";
import type { SeasonDays } from "@/lib/points/load";
import { seasonsAfter } from "@/lib/seasons/name";

/** The seasons there are, newest first, with a "+" that adds the ones that follow. */
export function SeasonList({ seasons, today }: { seasons: SeasonDays[]; today: string }) {
  const router = useRouter();
  const can = useCan();
  const [open, setOpen] = useState(false);
  const [newest] = seasons;
  return (
    <>
      <ManageHead
        title="시즌"
        beside={
          newest && can("seasons:write") ? (
            <ManageButton kind="add" label="시즌 추가" onClick={() => setOpen(true)} />
          ) : null
        }
      />
      <ul className="divide-y divide-soft-line border-y border-line">
        {seasons.map((season) => (
          <li key={season.name} className="flex flex-wrap items-center gap-x-6 gap-y-1 py-4">
            <span className="w-24 font-semibold text-ink">{season.name}</span>
            <span className="text-small text-muted tabular-nums">
              {formatDay(season.startsOn)} – {formatDay(season.endsOn)}
            </span>
            <span className="ml-auto flex gap-1.5">
              {season.startsOn <= today && today <= season.endsOn ? <Pill>이번 시즌</Pill> : null}
              {season.counts ? (
                <Pill tone="bg-green-100 text-green-800">활동 점수 집계</Pill>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
      {open ? (
        <NewSeasons
          names={seasonsAfter(newest.year, newest.term, 4)}
          onSaved={router.refresh}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

/** A year of seasons to choose from: seasons.add. Their days follow from the season itself. */
function NewSeasons({
  names,
  onSaved,
  onClose,
}: {
  names: string[];
  onSaved: () => void;
  onClose: () => void;
}) {
  const [chosen, setChosen] = useState<string[]>([names[0]]);
  const save = async (): Promise<EditOutcome> => {
    if (!chosen.length) return "추가할 시즌을 선택해 주세요.";
    const result = await runOp("seasons.add", { seasons: chosen });
    if (!result.ok) return result.message;
    onSaved();
    return null;
  };
  return (
    <EditorPeek title="시즌 추가" width="max-w-[420px]" onSave={save} onClose={onClose}>
      <ul className="grid gap-3">
        {names.map((name) => (
          <li key={name}>
            <label className="flex cursor-pointer items-center gap-2.5 text-ink">
              <Checkbox
                checked={chosen.includes(name)}
                onChange={(event) =>
                  setChosen((now) =>
                    names.filter((entry) =>
                      entry === name ? event.target.checked : now.includes(entry),
                    ),
                  )
                }
              />
              {name}
            </label>
          </li>
        ))}
      </ul>
    </EditorPeek>
  );
}
