"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { ManageButton } from "@/components/edit/ManageButton";
import { useCan } from "@/lib/ops/client";
import type { Recruitment } from "@/lib/recruitment/phase";

// Downloaded only by those who open it; the card itself is for everyone.
const RecruitmentEditor = dynamic(() =>
  import("./RecruitmentEditor").then((module) => module.RecruitmentEditor),
);

/** The card's pencil for the round it announces and "+" for another; nothing for those who may not edit them. */
export function ManageRecruitment({ round }: { round: Recruitment | null }) {
  const router = useRouter();
  const [open, setOpen] = useState<"add" | "edit" | null>(null);
  if (!useCan()("recruitments:write")) return null;
  return (
    <>
      <span className="inline-flex">
        {round ? (
          <ManageButton
            kind="edit"
            label={`${round.generation}기 리크루팅 수정`}
            onClick={() => setOpen("edit")}
          />
        ) : null}
        <ManageButton kind="add" label="리크루팅 추가" onClick={() => setOpen("add")} />
      </span>
      {open ? (
        <RecruitmentEditor
          round={open === "edit" ? round : null}
          onSaved={router.refresh}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </>
  );
}
