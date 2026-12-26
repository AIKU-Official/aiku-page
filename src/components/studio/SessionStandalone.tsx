"use client";

import { useState } from "react";

import { getProgramSession } from "@/actions/studio";
import { BackLink } from "@/components/navigation/BackLink";
import { usePageTitle } from "@/lib/navigation/use-page-title";
import type { ProgramSession } from "@/lib/studio/load-sessions";
import { PROGRAMS, programHref, type ProgramSlug } from "@/lib/studio/programs";
import { sessionAnchor } from "@/lib/studio/timeline";
import { useToday } from "@/lib/studio/use-today";

import { OpenedSession } from "./OpenedSession";
import { StudioGate } from "./StudioGate";

/**
 * One session on its own page: where phones open a session card, and the
 * opened card's expand control leads. Loads in the browser with the member's
 * session, like the program page.
 */
export function SessionStandalone({ slug, sessionId }: { slug: ProgramSlug; sessionId: string }) {
  return (
    <StudioGate
      load={(token) => getProgramSession(token, slug, sessionId)}
      loading="일정을 불러오는 중입니다…"
    >
      {(session) => <SessionPage slug={slug} loaded={session} />}
    </StudioGate>
  );
}

function SessionPage({ slug, loaded }: { slug: ProgramSlug; loaded: ProgramSession }) {
  const [session, setSession] = useState(loaded);
  const today = useToday();
  // "26-2 Seminar 15회 · AIKU Dashboard"
  usePageTitle(`${session.season} ${PROGRAMS[slug].label} ${session.title} · AIKU Dashboard`);
  return (
    <>
      <BackLink
        fallback={{
          href: `${programHref(slug, session.season)}#${sessionAnchor(session.date)}`,
          label: `${PROGRAMS[slug].label} ${session.season}`,
        }}
      />
      <article className="mt-5 grid grid-cols-1 gap-4 max-sm:mt-4">
        <OpenedSession slug={slug} session={session} now={today} onChange={setSession} />
      </article>
    </>
  );
}
