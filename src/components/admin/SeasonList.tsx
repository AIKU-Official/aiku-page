"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Checkbox } from "@/components/admin/ui";
import { EditorPeek, type EditOutcome } from "@/components/edit/EditorPeek";
import { ManageButton } from "@/components/edit/ManageButton";
import { Pill } from "@/components/ui/Pill";
import { runOp, useCan } from "@/lib/ops/client";
import type { SeasonRow } from "@/lib/points/period";
import { seasonsAfter } from "@/lib/seasons/name";

/** The seasons there are, newest first, with a "+" that adds the ones that follow. */
export function SeasonList({ seasons }: { seasons: SeasonRow[] }) {
  const router = useRouter();
  const can = useCan();
  const [open, setOpen] = useState(false);
  const [newest] = seasons;
  return (
    <section className="site-container grid gap-4 pt-12" aria-labelledby="season-list-title">
      <div className="flex items-center gap-2">
        <h2 id="season-list-title" className="text-heading text-ink">
          시즌
        </h2>
        {newest && can("seasons:write") ? (
          <ManageButton kind="add" label="시즌 추가" onClick={() => setOpen(true)} />
        ) : null}
      </div>
      <ul className="flex flex-wrap gap-2">
        {seasons.map((season) => (
          <li key={season.name}>
            <Pill>{season.name}</Pill>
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
    </section>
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
    if (!chosen.length) return "추가할 시즌을 골라 주세요.";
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
