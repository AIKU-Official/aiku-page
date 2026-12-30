"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { EditorPeek, type EditOutcome } from "@/components/edit/EditorPeek";
import { PeopleInput } from "@/components/edit/PeopleInput";
import { GroupHeading } from "@/components/ui/GroupHeading";
import type { Signup } from "@/lib/manage/load";
import type { Person } from "@/lib/members/people";
import { runOp, useCan } from "@/lib/ops/client";

const accountOf = ({ login_id, email }: Signup) =>
  login_id ? `AIKU 아이디 ${login_id}` : (email ?? "이메일 없음");
const claimOf = ({ name, generation }: Signup) =>
  `${generation ? `${generation}기` : "존재하지 않는 기수"} ${name}`;

/** Accounts whose name, generation and student ID did not match the roster, to approve or turn down; nothing when none wait. */
export function SignupRequests({ requests }: { requests: Signup[] }) {
  const can = useCan()("signup_requests:write");
  const [open, setOpen] = useState<Signup | null>(null);
  // The panel stays until it has folded away, its request gone from the list by then.
  if (!requests.length && !open) return null;
  return (
    <section aria-label="가입 요청" className="mb-10 grid gap-4">
      <GroupHeading title="가입 요청" count={`${requests.length}건`} />
      <ul className="-mt-4 divide-y divide-soft-line border-b border-line">
        {requests.map((request) => (
          <li key={request.id}>
            <button
              type="button"
              disabled={!can}
              onClick={() => setOpen(request)}
              className="grid w-full cursor-pointer gap-1 px-4 py-4 text-left transition-colors hover:bg-surface-soft disabled:cursor-default max-sm:px-0"
            >
              <span className="flex items-baseline justify-between gap-3">
                <span className="truncate font-semibold text-ink">{claimOf(request)}</span>
                <span className="shrink-0 text-label text-muted tabular-nums">
                  {request.requested_at_kst}
                </span>
              </span>
              <span className="truncate text-small text-muted">
                {accountOf(request)} · {request.attempts}회 시도
              </span>
            </button>
          </li>
        ))}
      </ul>
      {open ? <SignupEditor request={open} onClose={() => setOpen(null)} /> : null}
    </section>
  );
}

/** One request: signups.approve with the member it belongs to, or signups.reject. */
function SignupEditor({ request, onClose }: { request: Signup; onClose: () => void }) {
  const router = useRouter();
  const [people, setPeople] = useState<Person[]>(() => {
    const same = request.candidates.filter((member) => member.same_generation);
    return same.length === 1 ? [{ ref: same[0].id, name: same[0].name, guest: false }] : [];
  });
  const approve = async (): Promise<EditOutcome> => {
    if (!people.length) return "이 계정과 연결할 학회원을 선택해 주세요.";
    const result = await runOp("signups.approve", { request: request.id, member: people[0].ref });
    if (!result.ok) return result.message;
    router.refresh();
    return null;
  };
  return (
    <EditorPeek
      title="가입 요청"
      about={`${claimOf(request)} · ${accountOf(request)}`}
      width="max-w-[520px]"
      words={{ save: "승인", remove: "거절" }}
      onSave={approve}
      remove={{
        question: `${request.name}님의 가입 요청을 거절하시겠습니까?`,
        consequence: async () => ({
          text: request.login_id
            ? `AIKU 아이디 ${request.login_id}도 함께 삭제되며, 되돌릴 수 없습니다. 다시 가입할 수는 있습니다.`
            : "요청이 목록에서 삭제되며, 되돌릴 수 없습니다. 같은 계정으로 다시 요청할 수는 있습니다.",
        }),
        run: async () => {
          const result = await runOp("signups.reject", { request: request.id });
          if (!result.ok) return result.message;
          router.refresh();
          return null;
        },
      }}
      onClose={onClose}
    >
      <PeopleInput label="연결할 학회원" max={1} value={people} onChange={setPeople} />
      <p className="text-small text-muted">
        이름, 기수, 학번 중 하나가 명단과 달라 자동으로 연결되지 않았습니다. 본인이 맞는지 확인한 뒤
        승인해 주세요.
      </p>
    </EditorPeek>
  );
}
