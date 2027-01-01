"use client";

import { type ReactNode, useState } from "react";

import { getMyRights } from "@/actions/ops";
import { MemberGate } from "@/components/auth/MemberGate";
import { ManageButton } from "@/components/edit/ManageButton";
import { EmptyNotice } from "@/components/ui/EmptyNotice";
import { ManageHead } from "@/components/ui/ManageHead";
import { Pill } from "@/components/ui/Pill";
import { runOp, useCan } from "@/lib/ops/client";
import { RECRUITING_DAYS } from "@/lib/recruitment/official-days";
import { type Recruitment, recruitmentPhase } from "@/lib/recruitment/phase";
import { toRecruitment } from "@/lib/recruitment/row";
import type { ActionResult } from "@/lib/result";
import { formatDay } from "@/lib/time/days";

import { PHASE_LABELS } from "./phase-labels";
import { RecruitmentEditor } from "./RecruitmentEditor";

type Page = { rounds: Recruitment[]; checkedAt: number };

/** recruitments.list, for those who may ask it. The database checks again. */
async function loadRecruiting(accessToken: string): Promise<ActionResult<Page>> {
  const [rights, list] = await Promise.all([
    getMyRights(accessToken),
    runOp<{ rounds: Parameters<typeof toRecruitment>[0][] }>("recruitments.list", {}),
  ]);
  if (!rights.ok) return rights;
  if (!rights.data.includes("recruiting:read"))
    return { ok: false, message: "기술학술부장 이상의 권한이 있는 학회원만 이용할 수 있습니다." };
  if (!list.ok) return list;
  return {
    ok: true,
    message: "",
    data: { rounds: list.data.rounds.map(toRecruitment), checkedAt: Date.now() },
  };
}

/**
 * 리크루팅: every round, past ones too; the site itself announces only the one under
 * way. Who may open the page is not said on it, by the owner's choice: 운영자's 권한 tab does.
 */
export function Recruiting() {
  return (
    <MemberGate
      load={loadRecruiting}
      loading="리크루팅을 불러오는 중입니다…"
      signedOut="리크루팅 페이지는 로그인한 학회원 중 권한이 있는 경우에만 이용할 수 있습니다."
      refused={{
        text: "학회원으로 확인된 계정만 이용할 수 있습니다.",
        action: { href: "/login", label: "학회원 확인" },
      }}
    >
      {(page, _member, reload) => <Rounds {...page} reload={() => void reload()} />}
    </MemberGate>
  );
}

function Rounds({ rounds, checkedAt, reload }: Page & { reload: () => void }) {
  const can = useCan();
  const mayEdit = can("recruitments:write");
  const [open, setOpen] = useState<Recruitment | "new" | null>(null);
  const close = () => setOpen(null);

  return (
    <>
      <ManageHead
        title="일정"
        beside={
          mayEdit ? (
            <ManageButton kind="add" label="리크루팅 추가" onClick={() => setOpen("new")} />
          ) : null
        }
      />
      {rounds.length ? (
        <ul className="divide-y divide-soft-line border-y border-line">
          {rounds.map((round) => {
            const phase = recruitmentPhase(round, checkedAt);
            return (
              <li key={round.generation} className="py-5">
                <div className="flex items-center gap-2">
                  <h3 className="text-subheading font-bold text-ink">{round.generation}기</h3>
                  <Pill tone={phase === "open" ? "bg-green-100 text-green-800" : undefined}>
                    {PHASE_LABELS[phase]}
                  </Pill>
                  {mayEdit ? (
                    <span className="-my-1 ml-auto inline-flex">
                      <ManageButton
                        kind="edit"
                        label={`${round.generation}기 리크루팅 수정`}
                        onClick={() => setOpen(round)}
                      />
                    </span>
                  ) : null}
                </div>
                <dl className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2 text-small tabular-nums">
                  <Row name={RECRUITING_DAYS.recruiting_start_day}>
                    {formatDay(round.recruitingStartDay)}
                  </Row>
                  <Row name={RECRUITING_DAYS.recruiting_close_day}>
                    {formatDay(round.recruitingCloseDay)}
                  </Row>
                  <Row name={RECRUITING_DAYS.recruiting_final_day}>
                    {round.recruitingFinalDay ? formatDay(round.recruitingFinalDay) : "미정"}
                  </Row>
                  <Row name="사이트 안내">
                    {formatDay(round.announcedFrom)} – {formatDay(round.announcedUntil)}
                  </Row>
                  <Row name="지원서">
                    <a
                      href={round.applyUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="block truncate text-green-800 underline-offset-4 hover:underline"
                    >
                      {round.applyUrl}
                    </a>
                  </Row>
                </dl>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyNotice>등록된 리크루팅 일정이 없습니다.</EmptyNotice>
      )}

      {open ? (
        <RecruitmentEditor round={open === "new" ? null : open} onSaved={reload} onClose={close} />
      ) : null}
    </>
  );
}

function Row({ name, children }: { name: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted">{name}</dt>
      <dd className="min-w-0 text-ink">{children}</dd>
    </>
  );
}
