"use client";

import { PeopleInput } from "@/components/edit/PeopleInput";
import { Button } from "@/components/ui/Button";
import { controlClassName } from "@/components/ui/fields";
import { IconButton } from "@/components/ui/IconButton";
import { CloseIcon } from "@/components/ui/icons";
import { type Rank, RankPill, RANKS } from "@/components/ui/ranks";
import type { AwardsDraft, AwardTeam } from "@/lib/aikuthons/award-edits";

/** The winners by rank: what the prize is called, and each team that took it. */
export function WinnersField({
  awards,
  onChange,
}: {
  awards: AwardsDraft;
  onChange: (awards: AwardsDraft) => void;
}) {
  const change = (key: string, next: Partial<AwardTeam>) =>
    onChange({
      ...awards,
      teams: awards.teams.map((team) => (team.key === key ? { ...team, ...next } : team)),
    });
  const add = (rank: Rank) =>
    onChange({
      ...awards,
      teams: [
        ...awards.teams,
        { key: crypto.randomUUID(), stored: null, rank, name: "", people: [] },
      ],
    });
  return (
    <div className="grid gap-4 border-t border-soft-line pt-5">
      {RANKS.map((rank) => {
        const teams = awards.teams.filter((team) => team.rank === rank);
        return (
          <section key={rank} aria-label={`${rank}등`} className="grid gap-2">
            <div className="flex min-h-10 items-center gap-3">
              <RankPill rank={rank} />
              {teams.length ? (
                <input
                  aria-label={`${rank}등 상 이름`}
                  value={awards.prizes[rank]}
                  placeholder="상 이름 (선택)"
                  onChange={(event) =>
                    onChange({
                      ...awards,
                      prizes: { ...awards.prizes, [rank]: event.target.value },
                    })
                  }
                  className={`${controlClassName} !w-44`}
                />
              ) : null}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                fullWidthOnMobile={false}
                className="ml-auto"
                onClick={() => add(rank)}
              >
                팀 추가
              </Button>
            </div>
            {teams.map((team) => (
              <div key={team.key} className="flex items-start gap-2 max-sm:flex-wrap">
                <input
                  aria-label={`${rank}등 팀 이름`}
                  value={team.name}
                  placeholder="팀 이름"
                  onChange={(event) => change(team.key, { name: event.target.value })}
                  className={`${controlClassName} !w-44 shrink-0 max-sm:!w-auto max-sm:flex-1`}
                />
                <div className="min-w-0 flex-1 max-sm:order-1 max-sm:basis-full">
                  <PeopleInput
                    label={`${rank}등 ${team.name || "팀"} 팀원`}
                    hideLabel
                    guests
                    placeholder="팀원"
                    value={team.people}
                    onChange={(people) => change(team.key, { people })}
                  />
                </div>
                <IconButton
                  label={`${rank}등 ${team.name || "팀"} 제외`}
                  title="제외"
                  className="mt-1.5"
                  onClick={() =>
                    onChange({
                      ...awards,
                      teams: awards.teams.filter((other) => other.key !== team.key),
                    })
                  }
                >
                  <CloseIcon className="size-4" />
                </IconButton>
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
}
