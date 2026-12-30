"use client";

import clsx from "clsx";
import { useRouter } from "next/navigation";
import { type CSSProperties, useState } from "react";

import { ManageButton } from "@/components/edit/ManageButton";
import { AccessIcon, RoleSigns } from "@/components/members/RoleSigns";
import {
  ACCESS_LEVELS,
  ACCESS_NAMES,
  type AccessHolder,
  accessLabel,
  type AccessLevel,
} from "@/lib/members/access";
import { isDepartmentHead } from "@/lib/members/positions";
import { useCan } from "@/lib/ops/client";

import { GiveAccess, MemberAccess, TransferRoot } from "./AccessEditor";
import { ManageHead } from "./ManageHead";

/** What each right adds to the one under it. */
const GIVES: Record<AccessLevel, string> = {
  external: "대외용 홈페이지, 본인 계정과 프로필",
  general: "Dashboard, Projects, CLI와 MCP",
  recruiting: "리크루팅 일정 관리",
  tech: "회원 정보를 제외한 콘텐츠 관리",
  president: "운영자 페이지, 회원 정보, 직책과 권한 관리",
  root: "관리자 페이지, 루트 권한 이전",
};

/** The layers from the top. 외부 is no layer: it stands outside the pyramid. */
const LAYERS = ACCESS_LEVELS.filter((level) => level !== "external").toReversed();
const TONES: Partial<Record<AccessLevel, string>> = {
  root: "bg-green-500/60",
  president: "bg-green-500/45",
  tech: "bg-green-500/30",
  recruiting: "bg-green-500/20",
  general: "bg-green-500/10",
};
/** A layer's slanted sides, its corners taken off; --in is how far its head is in from its foot. */
const SHAPE = `polygon(${[
  "calc(var(--in) + 4px) 0",
  "calc(100% - var(--in) - 4px) 0",
  "calc(100% - var(--in) - 1px) 1.5px",
  "calc(100% - var(--in) + 2px) 5px",
  "calc(100% - 2px) calc(100% - 5px)",
  "calc(100% - 1px) calc(100% - 1.5px)",
  "calc(100% - 5px) 100%",
  "5px 100%",
  "1px calc(100% - 1.5px)",
  "2px calc(100% - 5px)",
  "calc(var(--in) - 2px) 5px",
  "calc(var(--in) + 1px) 1.5px",
].join(", ")})`;
/** How wide the pyramid is, in percent, at the head of a layer, and so at the foot of the one above. */
const widthAt = (index: number) => 5 + (95 * index) / LAYERS.length;
const SHOWN_AT_FIRST = 12;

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
    <Names members={heldBy(level)} onOpen={mayGive && level !== "root" ? setMember : undefined} />
  );

  return (
    <>
      <ManageHead title="권한" />
      <p className="mb-6 text-small text-muted">
        피라미드의 위쪽 권한은 아래쪽 권한을 모두 포함합니다.
        {mayGive ? " 이름을 선택하면 권한을 변경할 수 있습니다." : ""}
      </p>
      <div aria-hidden="true" className="mx-auto mb-6 grid w-56 gap-1 lg:hidden">
        {LAYERS.map((level, index) => (
          <Layer key={level} level={level} index={index} className="h-9" />
        ))}
      </div>
      <div className="grid gap-1 max-lg:gap-5">
        {LAYERS.map((level, index) => (
          <section
            key={level}
            aria-labelledby={`access-${level}`}
            className="relative grid grid-cols-[20rem_minmax(0,1fr)] gap-x-16 max-lg:block"
          >
            {/* From behind the layer to the words. */}
            <span
              aria-hidden="true"
              className="absolute top-9 left-40 w-52 border-t border-line-strong max-lg:hidden"
            />
            <Layer
              level={level}
              index={index}
              // The lowest keeps its height however many names there are beside it.
              className={clsx("min-h-18 max-lg:hidden", level === "general" && "h-18")}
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

/** One layer of the pyramid, opaque so that the line from it starts at its edge. */
function Layer({
  level,
  index,
  className,
}: {
  level: AccessLevel;
  index: number;
  className: string;
}) {
  const [top, foot] = [widthAt(index), widthAt(index + 1)];
  return (
    <div
      style={
        {
          width: `${foot}%`,
          clipPath: SHAPE,
          "--in": `${((foot - top) / 2 / foot) * 100}%`,
        } as CSSProperties
      }
      className={clsx("relative justify-self-center bg-surface", className)}
    >
      <div
        className={clsx(
          "grid size-full place-items-center",
          TONES[level],
          index === 0 && "pt-[20%]",
        )}
      >
        <AccessIcon level={level} />
      </div>
    </div>
  );
}

/** The members with one right, by generation from the newest; many are cut short until asked for. */
function Names({
  members,
  onOpen,
}: {
  members: AccessHolder[];
  onOpen?: (member: AccessHolder) => void;
}) {
  const [all, setAll] = useState(false);
  if (!members.length) return <p className="self-center text-small text-muted">해당 학회원 없음</p>;
  const more = members.length - SHOWN_AT_FIRST;
  const shown = all ? members : members.slice(0, SHOWN_AT_FIRST);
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

/** A member with a right, and the position they hold now: 회장 and 부회장 in words, the head of a department as their icon. */
function Name({ member, onOpen }: { member: AccessHolder; onOpen?: () => void }) {
  const [title] = member.titles.filter((held) => !held.endsWith("부원"));
  const icon = title && isDepartmentHead(title) ? title : null;
  const className = clsx(
    icon ? "items-center" : "items-baseline",
    "inline-flex gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 whitespace-nowrap",
  );
  const text = (
    <>
      <span className="text-small font-semibold text-ink">{member.name}</span>
      {icon ? (
        <RoleSigns titles={[icon]} />
      ) : title ? (
        <span className="text-label text-muted">{title}</span>
      ) : null}
    </>
  );
  return onOpen ? (
    <button
      type="button"
      aria-label={[`${member.name} 권한 변경`, title].filter(Boolean).join(", ")}
      onClick={onOpen}
      className={clsx(className, "cursor-pointer transition-colors hover:border-line-strong")}
    >
      {text}
    </button>
  ) : (
    <span className={className}>{text}</span>
  );
}
