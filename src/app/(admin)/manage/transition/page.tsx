import type { Metadata } from "next";

import { TransitionBoard } from "@/components/manage/TransitionBoard";
import { requireAdmin } from "@/lib/auth/session";
import { ManageOperations } from "@/lib/manage/operations";

export const metadata: Metadata = {
  title: "기수 전환",
  description: "AIKU 차기 기수로의 전환을 준비하고 실행하는 페이지입니다.",
};

/** What the next generation needs, step by step, and the run that carries it out. */
export default async function ManageTransitionPage() {
  const { memberId } = await requireAdmin("/manage/transition");
  const operations = new ManageOperations(memberId);
  const transition = await operations.transition();
  return (
    <div className="pb-24 max-sm:pb-14">
      <TransitionBoard
        transition={transition}
        officers={transition ? await operations.handoverTo(transition.generation_number) : null}
        me={memberId}
      />
    </div>
  );
}
