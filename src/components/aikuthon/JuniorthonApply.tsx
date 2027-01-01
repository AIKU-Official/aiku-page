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
import { type Reveal, toReveal } from "@/lib/aikuthons/reveal";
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
 * are open: for a visitor, to sign in and come back; for a 주니어 by the grade of the day of
 * the contest, which the database says (may_apply), the form, or once they have applied,
 * 신청 수정, which opens their answers to change or take back. Nothing for any other member.
 */
export function JuniorthonApply({ event }: { event: Aikuthon }) {
  const account = useMemberAccount();
  const path = usePathname();
  const member = account?.member ?? null;
  const memberId = member?.id ?? null;
  const insider = member?.insider ?? false;
  // undefined until it is known that they may apply, and whether they did.
  const [mine, setMine] = useState<{
    of: string;
    application: StoredApplication | null;
    teamsReveal: Reveal;
  }>();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!memberId || !insider) return;
    let cancelled = false;
    void runOp<TeamsAnswer>("aikuthons.teams", { aikuthon: event.id }).then((answer) => {
      if (!cancelled && answer.ok && answer.data.may_apply) {
        setMine({
          of: memberId,
          application: ownApplication(answer.data, memberId),
          teamsReveal: toReveal(answer.data.teams_reveal),
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [memberId, insider, event.id]);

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
  if (mine?.of !== memberId) return null;
  const known = mine.application;
  return (
    <>
      <Button
        type="button"
        variant={known ? "secondary" : "dark"}
        fullWidthOnMobile={false}
        className="shrink-0"
        onClick={() => setOpen(true)}
      >
        {known ? "신청 수정" : "참가 신청"}
      </Button>
      {open ? (
        <ApplicationEditor
          event={{ id: event.id, name: event.name }}
          mine={known}
          teamsReveal={mine.teamsReveal}
          onSaved={(application) => {
            setMine({ ...mine, application });
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
