"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { EditorPeek, type EditOutcome } from "@/components/edit/EditorPeek";
import { ManageButton } from "@/components/edit/ManageButton";
import { useOperations } from "@/components/edit/use-operations";
import { CheckboxField } from "@/components/ui/fields";
import { ManageHead } from "@/components/ui/ManageHead";
import { Pill } from "@/components/ui/Pill";
import { useCan } from "@/lib/ops/client";
import { seasonsAfter } from "@/lib/seasons/name";
import type { SeasonDays } from "@/lib/seasons/repository";
import { formatDay } from "@/lib/time/days";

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
  const { save: run } = useOperations(onSaved);
  const save = async (): Promise<EditOutcome> =>
    chosen.length
      ? run([{ name: "seasons.add", args: { seasons: chosen } }])
      : "추가할 시즌을 선택해 주세요.";
  return (
    <EditorPeek title="시즌 추가" width="max-w-[420px]" onSave={save} onClose={onClose}>
      <ul className="grid gap-3">
        {names.map((name) => (
          <li key={name}>
            <CheckboxField
              label={name}
              checked={chosen.includes(name)}
              onChange={(event) =>
                setChosen((now) =>
                  names.filter((entry) =>
                    entry === name ? event.target.checked : now.includes(entry),
                  ),
                )
              }
            />
          </li>
        ))}
      </ul>
    </EditorPeek>
  );
}
