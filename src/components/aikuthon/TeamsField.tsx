"use client";

import { useState } from "react";

import { PeopleInput } from "@/components/edit/PeopleInput";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { CloseIcon } from "@/components/ui/icons";
import { SidewaysScroll } from "@/components/ui/SidewaysScroll";
import {
  answerLabel,
  draftStep,
  type JuniorthonDraft,
  QUESTION_NAMES,
  APPLICATION_QUESTIONS,
  type TeamsAnswer,
  teamDrafts,
  unplaced,
} from "@/lib/aikuthons/juniorthon";
import { runOp } from "@/lib/ops/client";

import { RevealField } from "./RevealField";

/**
 * A JUNIORTHON's applicants and teams, in its editor: who applied with their answers, the
 * strongest first; a draft made of them (teams of the contest's size, skill shared out
 * evenly), which then can be changed member by member; and when the teams are public. Nothing is kept until the editor is saved.
 */
export function TeamsField({
  aikuthon,
  draft,
  size,
  sizeSaved,
  onChange,
}: {
  aikuthon: string;
  draft: JuniorthonDraft;
  /** How many a team has, in words; null while the contest does not say. */
  size: string | null;
  /** Whether that is what is stored: the draft is made from what is stored. */
  sizeSaved: boolean;
  onChange: (draft: JuniorthonDraft) => void;
}) {
  const [drafting, setDrafting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const left = unplaced(draft);

  const makeDraft = async () => {
    setDrafting(true);
    setProblem(null);
    const answer = await runOp<TeamsAnswer>(draftStep(aikuthon).name, draftStep(aikuthon).args);
    setDrafting(false);
    if (!answer.ok) setProblem(answer.message);
    else onChange({ ...draft, teams: teamDrafts(answer.data.teams) });
  };
  const changeTeam = (key: string, people: JuniorthonDraft["teams"][number]["people"]) =>
    onChange({
      ...draft,
      teams: draft.teams.map((team) => (team.key === key ? { ...team, people } : team)),
    });

  return (
    <section aria-label="참가 신청과 팀" className="grid gap-4 border-t border-soft-line pt-5">
      <div className="flex min-h-10 items-center gap-3">
        <h3 className="text-subheading">참가 신청 {draft.applications.length}명</h3>
      </div>
      {draft.applications.length ? (
        <SidewaysScroll>
          <table className="w-full text-small">
            <thead className="text-muted">
              <tr className="border-b border-soft-line text-left">
                <th className="py-1.5 pr-4 font-medium whitespace-nowrap">이름</th>
                {QUESTION_NAMES.map((question) => (
                  <th key={question} className="py-1.5 pr-4 font-medium whitespace-nowrap">
                    {APPLICATION_QUESTIONS[question].label}
                  </th>
                ))}
                <th className="py-1.5 text-right font-medium whitespace-nowrap">점수</th>
              </tr>
            </thead>
            <tbody>
              {draft.applications.map((application) => (
                <tr key={application.member_id} className="border-b border-soft-line last:border-0">
                  <td className="py-1.5 pr-4 whitespace-nowrap text-ink">
                    {application.name}
                    {application.generation !== null ? (
                      <span className="ml-1 text-muted">{application.generation}기</span>
                    ) : null}
                  </td>
                  {QUESTION_NAMES.map((question) => (
                    <td key={question} className="py-1.5 pr-4 whitespace-nowrap text-body">
                      {answerLabel(question, application[question])}
                    </td>
                  ))}
                  <td className="py-1.5 text-right whitespace-nowrap text-body tabular-nums">
                    {Number(application.skill).toFixed(1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </SidewaysScroll>
      ) : (
        <p className="text-small text-muted">아직 참가 신청한 학회원이 없습니다.</p>
      )}

      <div className="flex min-h-10 flex-wrap items-center gap-2">
        <h3 className="mr-auto text-subheading">팀 {draft.teams.length}개</h3>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          fullWidthOnMobile={false}
          disabled={drafting || !sizeSaved || draft.applications.length < 2}
          onClick={makeDraft}
        >
          {drafting ? "구성 중…" : draft.teams.length ? "초안 재생성" : "초안 생성"}
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          fullWidthOnMobile={false}
          onClick={() =>
            onChange({
              ...draft,
              teams: [...draft.teams, { key: crypto.randomUUID(), people: [] }],
            })
          }
        >
          팀 추가
        </Button>
      </div>
      {problem ? <p className="text-small text-danger">{problem}</p> : null}
      {draft.teams.length ? (
        <ol className="grid gap-2">
          {draft.teams.map((team, i) => (
            <li key={team.key} className="flex items-start gap-2">
              <span className="mt-2.5 w-10 shrink-0 text-small font-semibold text-muted">
                {i + 1}팀
              </span>
              <div className="min-w-0 flex-1">
                <PeopleInput
                  label={`${i + 1}팀 팀원`}
                  hideLabel
                  placeholder="팀원"
                  value={team.people}
                  onChange={(people) => changeTeam(team.key, people)}
                />
              </div>
              <IconButton
                label={`${i + 1}팀 삭제`}
                title="삭제"
                className="mt-1.5"
                onClick={() =>
                  onChange({
                    ...draft,
                    teams: draft.teams.filter((other) => other.key !== team.key),
                  })
                }
              >
                <CloseIcon className="size-4" />
              </IconButton>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-small text-muted">
          {size
            ? `초안은 대회의 팀 인원(${size})에 맞추어 팀별 실력이 균등하도록 구성합니다.`
            : "초안은 신청자를 2인 1팀으로 묶어 팀별 실력이 균등하도록 구성합니다. 팀 인원을 지정하면 그에 맞추어 구성합니다."}{" "}
          나누어떨어지지 않으면 일부 팀의 인원이 많아집니다.
        </p>
      )}
      {sizeSaved ? null : (
        <p className="text-small text-muted">
          팀 인원을 변경했습니다. 저장한 후 초안을 생성할 수 있습니다.
        </p>
      )}
      {draft.teams.length && left.length ? (
        <p className="text-small text-muted">
          팀에 배정되지 않은 신청자: {left.map((application) => application.name).join(", ")}
        </p>
      ) : null}
      <RevealField
        label="팀 공개"
        value={draft.reveal}
        onChange={(reveal) => onChange({ ...draft, reveal })}
      />
    </section>
  );
}
