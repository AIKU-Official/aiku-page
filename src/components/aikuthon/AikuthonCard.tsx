import clsx from "clsx";
import { Fragment } from "react";

import { PersonNames } from "@/components/people/PersonName";
import { Eyebrow } from "@/components/ui/Eyebrow";
import { FieldTags } from "@/components/ui/FieldTags";
import { ArrowUpRightIcon } from "@/components/ui/icons";
import { Pill } from "@/components/ui/Pill";
import { RankPill } from "@/components/ui/ranks";
import { aikuthonAnchor } from "@/lib/aikuthons/anchor";
import { formatRun } from "@/lib/aikuthons/facts";
import { hiddenTask } from "@/lib/aikuthons/reveal";
import type { Aikuthon, AikuthonAward, AikuthonPartnerRole } from "@/lib/aikuthons/types";
import { todayInKorea } from "@/lib/time/days";

import { AikuthonStage } from "./AikuthonStage";
import { JuniorthonSign } from "./JuniorthonSign";
import { ManageAikuthon } from "./ManageAikuthon";

/** The last day of the contest. */
const lastDay = (event: Aikuthon) => event.endsOn ?? event.startsOn;

/**
 * The winning teams by rank, best first: one row per rank, holding every team
 * that took it (HAIKUTHON gave 최우수상 to three) under the rank's prize name.
 */
function prizeRows(awards: AikuthonAward[]) {
  const rows: { rank: AikuthonAward["rank"]; prize: string; teams: AikuthonAward[] }[] = [];
  for (const award of awards) {
    const row = rows.find((candidate) => candidate.rank === award.rank);
    if (row) row.teams.push(award);
    else rows.push({ rank: award.rank, prize: award.prize, teams: [award] });
  }
  return rows;
}

/** "2026.08.28 – 08.29", or one date when the event fits in a day. */
function formatDates(
  startsOn: string,
  endsOn: string | null,
  precision: "day" | "month" = "day",
): string {
  const [y, m, d] = startsOn.split("-");
  if (precision === "month") return `${y}.${m}`;
  const start = `${y}.${m}.${d}`;
  if (!endsOn || endsOn === startsOn) return start;
  const [y2, m2, d2] = endsOn.split("-");
  return y2 === y ? `${start} – ${m2}.${d2}` : `${start} – ${y2}.${m2}.${d2}`;
}

/**
 * One AIKUTHON. Every card has the same parts in the same order: date (and,
 * for a joint event held in an edition's place, which edition it replaced; while
 * it is announced, where it stands), name (after a sprout for a JUNIORTHON), task
 * and its field tags (for a coming contest, when they are revealed),
 * the facts 진행 and 평가, 주최, 주관 and 후원 when the event had them, 운영 (the
 * people who ran it), a JUNIORTHON's teams once revealed, then the prizes by rank,
 * the teams sharing a rank separated by "|". A fact that was not recorded shows a
 * dash rather than disappearing.
 */
export function AikuthonCard({ event, checkedAt }: { event: Aikuthon; checkedAt: number }) {
  const partners = (role: AikuthonPartnerRole) =>
    event.partners
      .filter((partner) => partner.role === role)
      .map((partner) => partner.name)
      .join(", ");
  const facts = [
    { label: "진행", value: formatRun(event) },
    // A coming contest's metric is revealed with its task.
    { label: "평가", value: event.taskRevealed ? event.metric : hiddenTask(event.taskReveal).fact },
    // Only on events run with other societies, institutions or companies.
    // AIKU is named first so a joint event does not read as the partner's alone.
    ...(partners("co_host") ? [{ label: "주최", value: `AIKU, ${partners("co_host")}` }] : []),
    ...(partners("supervisor") ? [{ label: "주관", value: partners("supervisor") }] : []),
    ...(partners("sponsor") ? [{ label: "후원", value: partners("sponsor") }] : []),
  ];
  const replaces = event.kind === "joint" && event.edition !== null;

  return (
    <article id={aikuthonAnchor(event)} className="scroll-mt-28 card p-8 max-sm:p-5">
      <div className="flex items-start justify-between gap-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
            <Eyebrow spacing="none">
              {formatDates(event.startsOn, event.endsOn, event.datePrecision)}
            </Eyebrow>
            {replaces ? <Pill>제{event.edition}회 대체</Pill> : null}
            <ManageAikuthon event={{ id: event.id, name: event.name }} />
            <AikuthonStage event={event} checkedAt={checkedAt} part="badge" />
          </div>
          <h3 className="mt-2 text-[1.5rem] leading-[1.3] font-extrabold tracking-[-0.025em] max-sm:text-[1.1875rem]">
            <JuniorthonSign kind={event.kind} />
            {event.name}
          </h3>
        </div>
        {/* Both while applications are open to a contest whose page is already revealed. */}
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          <AikuthonStage event={event} checkedAt={checkedAt} part="apply" />
          {event.competitionUrl ? (
            <a
              href={event.competitionUrl}
              target="_blank"
              rel="noreferrer"
              aria-label={`${event.name} 대회 페이지`}
              title="대회 페이지"
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-control border border-line bg-surface px-4 text-small font-semibold whitespace-nowrap text-ink transition-colors hover:border-line-strong hover:bg-surface-soft max-sm:size-9 max-sm:min-h-0 max-sm:justify-center max-sm:rounded-full max-sm:px-0"
            >
              <span className="max-sm:hidden">대회 페이지</span>
              <ArrowUpRightIcon className="size-4" />
            </a>
          ) : null}
        </div>
      </div>

      {!event.taskRevealed ? (
        <p className="mt-4 text-subheading text-muted max-sm:mt-3">
          {hiddenTask(event.taskReveal).task}
        </p>
      ) : event.taskTitle ? (
        <div className="mt-4 max-sm:mt-3">
          <p className="text-subheading">{event.taskTitle}</p>
          {event.taskDescription ? (
            <p className="mt-1.5 text-body">{event.taskDescription}</p>
          ) : null}
        </div>
      ) : null}

      <FieldTags tags={event.tags} className="mt-4 max-sm:mt-3" />

      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-small max-sm:mt-3">
        {facts.map((fact) => (
          <Fragment key={fact.label}>
            <dt className="text-muted">{fact.label}</dt>
            <dd className={clsx("min-w-0", fact.value ? "text-body" : "text-muted")}>
              {fact.value || "—"}
            </dd>
          </Fragment>
        ))}
        {/* Every event had organizers, so an empty list is a gap in the record: a dash. */}
        <dt className="text-muted">운영</dt>
        <dd className={clsx("min-w-0", event.organizers.length ? "text-body" : "text-muted")}>
          {event.organizers.length ? <PersonNames people={event.organizers} /> : "—"}
        </dd>
      </dl>

      {/* A JUNIORTHON's teams, from when they are revealed. */}
      {event.teams.length ? (
        <ol
          aria-label="팀"
          className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-2 max-sm:mt-3"
        >
          {event.teams.map((team) => (
            <li
              key={team.number}
              className="rounded-control border border-soft-line px-3 py-2 text-small text-body"
            >
              <span className="mr-2 font-semibold text-muted">{team.number}팀</span>
              <PersonNames people={team.people} />
            </li>
          ))}
        </ol>
      ) : null}

      <div className="mt-6 border-t border-soft-line pt-5 max-sm:mt-4 max-sm:pt-4">
        {event.awards.length ? (
          <ul className="grid gap-2.5" aria-label="수상">
            {prizeRows(event.awards).map((row) => (
              <li key={row.rank} className="grid grid-cols-[auto_1fr] items-baseline gap-x-2.5">
                <RankPill rank={row.rank} prize={row.prize} />
                {/* Teams that share the rank wrap beside the pill, not under it. */}
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-1">
                  {row.teams.map((award, index) => (
                    <Fragment key={award.teamName || index}>
                      {index > 0 ? (
                        <span aria-hidden className="text-line-strong">
                          |
                        </span>
                      ) : null}
                      <span className="flex min-w-0 flex-wrap items-baseline gap-x-2.5">
                        {award.teamName ? (
                          // Long team names are cut with "…" at about 12 characters; the
                          // full name shows on hover.
                          <span
                            title={award.teamName}
                            className="max-w-[12em] truncate font-semibold text-ink"
                          >
                            {award.teamName}
                          </span>
                        ) : null}
                        <span className="text-small text-body">
                          <PersonNames people={award.people} />
                        </span>
                      </span>
                    </Fragment>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        ) : lastDay(event) >= todayInKorea(checkedAt) ? (
          <p className="text-small text-muted">수상 팀은 대회가 끝나면 발표됩니다.</p>
        ) : (
          <p className="text-small text-muted">수상 기록을 정리하고 있습니다.</p>
        )}
      </div>
    </article>
  );
}
