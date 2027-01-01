import type { ReactNode } from "react";

import { SiteNavLink } from "@/components/navigation/SiteNavLink";
import { ACCESS_LEVELS, ACCESS_NAMES, mayRecruit } from "@/lib/access/rights";
import { type AccessHolder } from "@/lib/members/access";
import type { SheetSession } from "@/lib/attendance/sheet";
import { ROSTER_GRADE_LABELS, ROSTER_GRADES } from "@/lib/members/grades";
import { heldBy, type Officers } from "@/lib/members/org-chart";
import { DEPARTMENT_LEADS, SHOWN_POSITION_TITLES } from "@/lib/members/positions";
import type { RosterEntry } from "@/lib/members/types";
import type { MemberPoints } from "@/lib/points/repository";
import type { SeasonDays } from "@/lib/seasons/types";
import { formatPoints } from "@/lib/points/rules";
import { daysUntil } from "@/lib/recruitment/phase";
import { formatDay } from "@/lib/time/days";

const inDays = (days: number) => (days === 0 ? "오늘" : `D-${days}`);

/** Where each part of running the society stands, one line for each 운영자 page, which the line opens. */
export function Overview({
  today,
  next,
  period,
  atRisk,
  members,
  signups,
  access,
  successors,
  season,
  nextSeason,
}: {
  today: string;
  /** The next sheet to fill. */
  next: SheetSession | null;
  period: string;
  /** Who is at the 재이수 threshold; null while the period counts no points. */
  atRisk: MemberPoints[] | null;
  members: RosterEntry[];
  /** Sign-up requests waiting. */
  signups: number;
  /** Everyone with their right. */
  access: AccessHolder[];
  /** The officers of the next generation, null while none is recruited. */
  successors: Officers | null;
  season: SeasonDays | null;
  /** The first season after today's, null when none is stored yet. */
  nextSeason: SeasonDays | null;
}) {
  const offices = [...SHOWN_POSITION_TITLES, ...DEPARTMENT_LEADS];
  const open = offices.filter((title) => !heldBy(successors, title).length);
  const midnight = Date.parse(`${today}T00:00:00+09:00`);
  return (
    <ul className="divide-y divide-soft-line border-y border-line">
      <Line
        href={next ? `/manage/attendance?session=${next.id}` : "/manage/attendance"}
        name="출석부"
        state={next ? next.label : "예정된 일정 없음"}
        due={next ? inDays(daysUntil(next.date, midnight)) : null}
      >
        {next ? formatDay(next.date) : null}
      </Line>
      <Line
        href="/manage/points"
        name="활동 점수"
        state={atRisk ? `재이수 기준 해당 ${atRisk.length}명` : "미집계 중"}
        alert={atRisk?.length ? "state" : undefined}
        due={period}
      >
        {atRisk?.map(({ name, points }) => `${name} ${formatPoints(points.total)}점`).join(", ")}
      </Line>
      <Line
        href="/manage/members"
        name="회원"
        state={`${members.length}명`}
        alert={signups ? "due" : undefined}
        due={`가입 요청 ${signups}건`}
      >
        {ROSTER_GRADES.map(
          (grade) =>
            `${ROSTER_GRADE_LABELS[grade]} ${members.filter((member) => member.grade === grade).length}`,
        ).join(" · ")}
      </Line>
      <Line
        href="/manage/access"
        name="권한"
        state={`운영 권한 ${access.filter(({ level }) => mayRecruit(level)).length}명`}
        due={null}
      >
        {ACCESS_LEVELS.toReversed()
          .map(
            (level) =>
              `${ACCESS_NAMES[level]} ${access.filter((member) => member.level === level).length}`,
          )
          .join(" · ")}
      </Line>
      <Line
        href="/manage/handover"
        name="이임"
        state={
          successors
            ? `${successors.generation}기 직책 ${offices.length}개 중 ${offices.length - open.length}개 지정`
            : "차기 기수 미등록"
        }
        alert={successors && !successors.handoverDay ? "due" : undefined}
        due={
          !successors
            ? null
            : successors.handoverDay
              ? `권한 전환 ${inDays(daysUntil(successors.handoverDay, midnight))}`
              : "권한 전환일 미정"
        }
      >
        {successors && open.length ? `미정: ${open.join(", ")}` : null}
      </Line>
      <Line
        href="/manage/seasons"
        name="시즌"
        state={season?.name ?? "등록된 시즌 없음"}
        alert={nextSeason ? undefined : "due"}
        due={nextSeason ? `다음 시즌 ${nextSeason.name}` : "다음 시즌 미등록"}
      >
        {season ? `${formatDay(season.startsOn)} – ${formatDay(season.endsOn)}` : null}
      </Line>
    </ul>
  );
}

/** One page's line: its name, how it stands, the details, and at the right what comes next. */
function Line({
  href,
  name,
  state,
  due,
  alert,
  children,
}: {
  href: string;
  name: string;
  state: string;
  due: string | null;
  /** Which of the two waits for the officers. */
  alert?: "state" | "due";
  children: ReactNode;
}) {
  return (
    <li>
      <SiteNavLink
        href={href}
        prefetch={false}
        className="grid grid-cols-[7rem_15rem_minmax(0,1fr)_auto] items-baseline gap-x-6 gap-y-1 px-4 py-4 tabular-nums transition-colors hover:bg-surface-soft max-lg:grid-cols-[6rem_minmax(0,1fr)_auto] max-sm:grid-cols-[5rem_minmax(0,1fr)] max-sm:gap-x-3 max-sm:px-0"
      >
        <span className="text-small text-muted">{name}</span>
        <span className={`font-semibold ${alert === "state" ? "text-danger" : "text-ink"}`}>
          {state}
        </span>
        <span className="text-small text-body max-lg:order-1 max-lg:col-span-2 max-lg:col-start-2 max-sm:[grid-column:2]">
          {children}
        </span>
        <span
          className={`text-small max-sm:order-2 max-sm:col-start-2 ${alert === "due" ? "text-danger" : "text-muted"}`}
        >
          {due}
        </span>
      </SiteNavLink>
    </li>
  );
}
