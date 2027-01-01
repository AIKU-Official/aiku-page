"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { type OrgBox, OrgTree } from "@/components/members/OrgTree";
import { EmptyNotice } from "@/components/ui/EmptyNotice";
import { ArrowRightIcon } from "@/components/ui/icons";
import { ManageHead } from "@/components/ui/ManageHead";
import { type Handover, heldBy } from "@/lib/members/org-chart";
import { membersOf } from "@/lib/members/positions";
import { useCan } from "@/lib/ops/client";

import { HandoverCountdown, RecruitingLink } from "./HandoverCountdown";

const HandoverEditor = dynamic(() =>
  import("./HandoverEditor").then((module) => module.HandoverEditor),
);

type Member = { id: string; name: string };
/**
 * Who of those who hold a position stands in its nth box. Where fewer hold it than in the
 * other generation the last of them stands in the rest: one passes it to two, or two to one.
 */
const inSeat = (members: Member[], seat: number): Member | undefined =>
  members[seat] ?? members.at(-1);

/**
 * 이임: whom each position of the generation in office passes to, on the same tree as the
 * organisation chart. A press on a box names who takes it over (positions.*). On the
 * handover day the next generation is the one in office, and this page waits for the one after.
 */
export function HandoverBoard({
  office,
  next,
  me,
}: Handover & {
  /** Who is signed in. */
  me: string;
}) {
  const router = useRouter();
  const mayName = useCan()("positions:write");
  const [open, setOpen] = useState<OrgBox | null>(null);

  if (!next)
    return (
      <>
        <ManageHead title="이임" />
        <EmptyNotice>
          차기 기수의 리크루팅 일정을 등록하면 직책을 이어받을 담당자를 지정할 수 있습니다.{" "}
          <RecruitingLink />
        </EmptyNotice>
      </>
    );
  return (
    <>
      <ManageHead
        title="이임"
        beside={
          <span className="inline-flex items-center gap-1.5 self-end pb-1 text-small text-muted tabular-nums">
            {office.generation}기 <ArrowRightIcon className="size-3.5" /> {next.generation}기
          </span>
        }
      />
      <HandoverCountdown next={next} />

      <section
        aria-labelledby="next-chart"
        className="mt-12 border-t border-line pt-10 max-sm:mt-9 max-sm:pt-7"
      >
        <h3 id="next-chart" className="text-subheading text-ink">
          {next.generation}기 조직도
        </h3>
        <p className="mt-1 text-small text-muted">
          {office.generation}기의 직책을 이어받을 {next.generation}기 담당자를 지정합니다.
          {mayName ? " 직책을 선택하면 담당자를 변경할 수 있습니다." : ""}
        </p>
        <OrgTree
          className="mt-8 max-sm:mt-6"
          seats={(title) => Math.max(heldBy(office, title).length, heldBy(next, title).length)}
          people={(title, seat) => (
            <Passing
              from={inSeat(heldBy(office, title), seat)}
              to={inSeat(heldBy(next, title), seat)}
            />
          )}
          members={(title) => {
            const members = heldBy(next, membersOf(title));
            return members.length ? (
              <span className="flex w-full flex-wrap justify-center gap-x-3 border-t border-soft-line pt-2 text-small text-body max-sm:justify-end">
                {members.map(({ id, name }) => (
                  <span key={id}>{name}</span>
                ))}
              </span>
            ) : null;
          }}
          labelOf={(title, seat) =>
            `${next.generation}기 ${title} 지정, 현재 지정된 담당자 ${inSeat(heldBy(next, title), seat)?.name ?? "미정"}`
          }
          onOpen={mayName ? setOpen : undefined}
        />
      </section>

      {open ? (
        <HandoverEditor
          title={open}
          office={office}
          next={next}
          me={me}
          onSaved={router.refresh}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </>
  );
}

/** Who holds a position now and who takes it over, one under the other where a box is narrow. */
const Passing = ({ from, to }: { from?: Member; to?: Member }) => (
  <span className="flex items-center gap-2 whitespace-nowrap max-lg:flex-col max-lg:gap-1 max-sm:flex-row max-sm:gap-2">
    <span className="text-small text-muted">{from?.name ?? "미정"}</span>
    <ArrowRightIcon className="size-3.5 shrink-0 text-muted max-lg:rotate-90 max-sm:rotate-0" />
    <span className={to ? "font-semibold text-ink" : "text-muted"}>{to?.name ?? "미정"}</span>
  </span>
);
