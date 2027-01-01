"use client";

import clsx from "clsx";
import { useRouter } from "next/navigation";
import { type CSSProperties, useState } from "react";

import { ManageButton } from "@/components/edit/ManageButton";
import { AccessIcon, RoleSigns } from "@/components/people/RoleSigns";
import { ManageHead } from "@/components/ui/ManageHead";
import { ACCESS_LEVELS, ACCESS_NAMES, accessLabel, type AccessLevel } from "@/lib/access/rights";
import { type AccessHolder } from "@/lib/members/access";
import { isDepartmentLead, positionLabel, SHOWN_POSITION_TITLES } from "@/lib/members/positions";
import { useCan } from "@/lib/ops/client";

import { GiveAccess, MemberAccess, TransferRoot } from "./AccessEditor";

/** What each right adds to the one under it. */
const GIVES: Record<AccessLevel, string> = {
  external: "대외용 홈페이지, 본인 계정과 프로필",
  general: "Dashboard, Projects, CLI와 MCP",
  tech: "콘텐츠와 리크루팅 일정 관리",
  presidency: "운영자 페이지, 회원 정보, 직책과 권한 관리",
  root: "관리자 페이지, 루트 권한 이전",
};

/** The layers from the top. 외부 is no layer: it stands outside the pyramid. */
const LAYERS = ACCESS_LEVELS.filter((level) => level !== "external").toReversed();
const TONES: Partial<Record<AccessLevel, string>> = {
  root: "bg-green-500/60",
  presidency: "bg-green-500/45",
  tech: "bg-green-500/25",
  general: "bg-green-500/10",
};
/** The whole pyramid is cut out of its layers at once, so its sides stay straight however tall each layer is. */
const TRIANGLE = `polygon(${[
  "calc(50% - 1px) 1.5px",
  "calc(50% + 1px) 1.5px",
  "calc(50% + 2.5px) 5px",
  "calc(100% - 2.5px) calc(100% - 5px)",
  "calc(100% - 1.5px) calc(100% - 1.5px)",
  "calc(100% - 5px) 100%",
  "5px 100%",
  "1.5px calc(100% - 1.5px)",
  "2.5px calc(100% - 5px)",
  "calc(50% - 2.5px) 5px",
].join(", ")})`;
/** How many names a right shows until the rest are asked for: 외부 has the most of them. */
const shownAtFirst = (level: AccessLevel) => (level === "external" ? 24 : 12);

/**
 * Who may do what, drawn as a pyramid, since each right holds all of those under it:
 * the root at the top. A line leads from each layer to who stands in it, the highest
 * they reach; on narrow screens the pyramid is above the list. 외부, who are outside, are below
 * it. The "+" of a right gives it and a name changes that member's (access.set); the
 * root alone hands theirs over (roots.transfer).
 */
export function AccessPyramid({ members }: { members: AccessHolder[] }) {
  const router = useRouter();
  const can = useCan();
  const mayGive = can("access:write");
  const [giving, setGiving] = useState<AccessLevel | null>(null);
  const [member, setMember] = useState<AccessHolder | null>(null);

  const heldBy = (level: AccessLevel) => members.filter((row) => row.level === level);
  const head = (level: AccessLevel, icon?: string) => (
    <div className="grid min-h-[4.6875rem] content-center self-start max-lg:min-h-0">
      <div className="flex min-h-10 items-center gap-1.5">
        {icon === undefined ? null : (
          <span className={clsx("inline-flex", icon)}>
            <AccessIcon level={level} />
          </span>
        )}
        <h3 id={`access-${level}`} className="font-bold text-ink">
          {ACCESS_NAMES[level]}
        </h3>
        <span className="text-small text-muted tabular-nums">{heldBy(level).length}</span>
        {(level === "root" ? can("roots:write") : mayGive) ? (
          <ManageButton
            kind={level === "root" ? "edit" : "add"}
            label={level === "root" ? "루트 권한 이전" : `${accessLabel(level)} 배정`}
            onClick={() => setGiving(level)}
          />
        ) : null}
      </div>
      <p className="text-small text-pretty text-muted">{GIVES[level]}</p>
    </div>
  );
  const names = (level: AccessLevel) => (
    <Names
      members={heldBy(level)}
      atFirst={shownAtFirst(level)}
      onOpen={mayGive && level !== "root" ? setMember : undefined}
    />
  );

  return (
    <>
      <ManageHead title="권한" />
      <p className="mb-6 text-small text-muted">
        피라미드의 위쪽 권한은 아래쪽 권한을 모두 포함합니다.
        {mayGive ? " 이름을 선택하면 권한을 변경할 수 있습니다." : ""}
      </p>
      <Pyramid className="mx-auto mb-6 w-56 auto-rows-[2.25rem] gap-1 lg:hidden" />
      {/* Beside each other each layer is as tall as the words and names of its row, but for the
          lowest: it keeps its height, and a long list goes on under it in a row of its own. */}
      <div className="grid gap-1 max-lg:gap-5 lg:grid-cols-[20rem_minmax(0,1fr)] lg:grid-rows-[repeat(3,auto)_4.5rem_auto] lg:gap-x-16">
        <Pyramid className="z-1 row-[1/5] grid-rows-subgrid max-lg:hidden" />
        {LAYERS.map((level, index) => (
          <section
            key={level}
            aria-labelledby={`access-${level}`}
            style={{ "--row": index + 1 } as CSSProperties}
            className={clsx(
              "relative lg:col-start-2 lg:row-start-(--row)",
              index === LAYERS.length - 1 && "lg:row-end-[span_2]",
            )}
          >
            {/* From behind the layer to the words. */}
            <span
              aria-hidden="true"
              className="absolute top-9 right-[calc(100%+1rem)] w-52 border-t border-line-strong max-lg:hidden"
            />
            <div
              className={clsx(
                // Half a gap over each end, so that the line between two rights is in the middle of it.
                "grid grid-cols-[16rem_minmax(0,1fr)] gap-x-6 border-line max-lg:grid-cols-1 max-lg:gap-y-2 lg:-my-0.5",
                index > 0 && "border-t max-lg:pt-4",
              )}
            >
              {head(level, "lg:hidden")}
              {names(level)}
            </div>
          </section>
        ))}
      </div>
      <section
        aria-labelledby="access-external"
        className="mt-10 grid grid-cols-[20rem_minmax(0,1fr)] gap-x-16 border-t border-line pt-6 max-lg:mt-8 max-lg:grid-cols-1 max-lg:gap-y-2"
      >
        {head("external", "")}
        {names("external")}
      </section>

      {giving === "root" ? <TransferRoot onClose={() => setGiving(null)} /> : null}
      {giving && giving !== "root" ? (
        <GiveAccess level={giving} onSaved={router.refresh} onClose={() => setGiving(null)} />
      ) : null}
      {member ? (
        <MemberAccess member={member} onSaved={router.refresh} onClose={() => setMember(null)} />
      ) : null}
    </>
  );
}

/** The layers, the root's at the top; opaque, so that the line from each starts at its edge. */
function Pyramid({ className }: { className: string }) {
  return (
    <div
      aria-hidden="true"
      style={{ clipPath: TRIANGLE }}
      className={clsx("relative grid", className)}
    >
      {LAYERS.map((level, index) => (
        <div key={level} className="grid bg-surface">
          <div className={clsx("grid place-items-center", TONES[level], index === 0 && "pt-[6%]")}>
            <AccessIcon level={level} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** The members with one right, by generation from the newest; many are cut short until asked for. */
function Names({
  members,
  atFirst,
  onOpen,
}: {
  members: AccessHolder[];
  atFirst: number;
  onOpen?: (member: AccessHolder) => void;
}) {
  const [all, setAll] = useState(false);
  if (!members.length) return <p className="self-center text-small text-muted">해당 학회원 없음</p>;
  const more = members.length - atFirst;
  const shown = all ? members : members.slice(0, atFirst);
  return (
    <div className="grid content-center gap-3 lg:py-[1.21875rem]">
      {[...Map.groupBy(shown, (row) => row.generation)].map(([generation, rows]) => (
        <div key={generation} className="grid grid-cols-[2.25rem_minmax(0,1fr)] items-start">
          <p className="border-y border-transparent py-1.5 text-small text-muted tabular-nums">
            {generation}
          </p>
          <ul aria-label={generation} className="flex flex-wrap gap-1.5">
            {rows.map((row) => (
              <li key={row.id}>
                <Name member={row} onOpen={onOpen && (() => onOpen(row))} />
              </li>
            ))}
          </ul>
        </div>
      ))}
      {more > 0 ? (
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll(!all)}
          className="ml-9 w-fit cursor-pointer py-1 text-small font-semibold text-muted transition-colors hover:text-ink"
        >
          {all ? "접기" : `${more}명 더 보기`}
        </button>
      ) : null}
    </div>
  );
}

/**
 * A member with a right, and the positions they hold, held or are named for: 회장 and 부회장
 * in words with the generation, "9기 회장", and the lead of a department as their icon.
 */
function Name({ member, onOpen }: { member: AccessHolder; onOpen?: () => void }) {
  const officer = member.positions.filter(({ title }) => SHOWN_POSITION_TITLES.includes(title));
  const leads = member.positions.filter(({ title }) => isDepartmentLead(title));
  const className =
    "inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 whitespace-nowrap";
  const text = (
    <>
      <span className="text-small font-semibold text-ink">{member.name}</span>
      {officer.length ? (
        <span className="text-label text-muted">{officer.map(positionLabel).join(", ")}</span>
      ) : null}
      <RoleSigns positions={leads} />
    </>
  );
  return onOpen ? (
    <button
      type="button"
      aria-label={[`${member.name} 권한 변경`, ...[...officer, ...leads].map(positionLabel)].join(
        ", ",
      )}
      onClick={onOpen}
      className={clsx(className, "cursor-pointer transition-colors hover:border-line-strong")}
    >
      {text}
    </button>
  ) : (
    <span className={className}>{text}</span>
  );
}
