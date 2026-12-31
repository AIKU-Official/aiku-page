"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { Button, ButtonLink } from "@/components/ui/Button";
import { aikuthonAnchor } from "@/lib/aikuthons/anchor";
import {
  ownApplication,
  type StoredApplication,
  type TeamsAnswer,
} from "@/lib/aikuthons/juniorthon";
import type { Aikuthon } from "@/lib/aikuthons/types";
import { loginHref } from "@/lib/auth/return-to";
import { useMemberAccount } from "@/lib/auth/member";
import { runOp } from "@/lib/ops/client";

// Downloaded only by those who open it.
const ApplicationEditor = dynamic(() =>
  import("./ApplicationEditor").then((module) => module.ApplicationEditor),
);

/**
 * The application button of a JUNIORTHON that takes applications on the site, while they
 * are open: for a visitor, to sign in and come back; for a 주니어, the form, or once they
 * have applied, 신청 수정, which opens their answers to change or take back. Nothing for
 * any other member, whom it is not for (the database refuses them too).
 */
export function JuniorthonApply({ event }: { event: Aikuthon }) {
  const account = useMemberAccount();
  const path = usePathname();
  const member = account?.member ?? null;
  const memberId = member?.id ?? null;
  // undefined while it is not known whether they applied.
  const [mine, setMine] = useState<{ of: string; application: StoredApplication | null }>();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!memberId || member?.grade !== "junior") return;
    let cancelled = false;
    void runOp<TeamsAnswer>("aikuthons.teams", { aikuthon: event.id }).then((answer) => {
      if (!cancelled && answer.ok) {
        setMine({ of: memberId, application: ownApplication(answer.data, memberId) });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [memberId, member?.grade, event.id]);

  if (account === undefined) return null;
  if (!member) {
    return (
      <ButtonLink
        href={loginHref(`${path}#${aikuthonAnchor(event)}`)}
        variant="dark"
        fullWidthOnMobile={false}
        className="shrink-0"
      >
        로그인 후 참가 신청
      </ButtonLink>
    );
  }
  if (member.grade !== "junior") return null;
  const known = mine?.of === memberId ? mine.application : undefined;
  return (
    <>
      <Button
        type="button"
        variant={known ? "secondary" : "dark"}
        fullWidthOnMobile={false}
        className="shrink-0"
        disabled={known === undefined}
        onClick={() => setOpen(true)}
      >
        {known ? "신청 수정" : "참가 신청"}
      </Button>
      {open && known !== undefined ? (
        <ApplicationEditor
          event={{ id: event.id, name: event.name }}
          mine={known}
          onSaved={(application) => {
            setMine({ of: memberId!, application });
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
