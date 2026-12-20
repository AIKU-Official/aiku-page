"use client";

import { useState } from "react";

import { getProgramSession } from "@/actions/studio";
import { BackLink } from "@/components/navigation/BackLink";
import type { ProgramSession } from "@/lib/studio/load-sessions";
import { PROGRAMS, programHref, type ProgramSlug } from "@/lib/studio/programs";
import { sessionAnchor, todayInKorea } from "@/lib/studio/timeline";

import { seasonTracks } from "./SessionFace";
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
      {(session, member) => <SessionPage slug={slug} loaded={session} memberId={member.id} />}
    </StudioGate>
  );
}

function SessionPage({
  slug,
  loaded,
  memberId,
}: {
  slug: ProgramSlug;
  loaded: ProgramSession;
  memberId: string;
}) {
  const [session, setSession] = useState(loaded);
  return (
    <>
      <BackLink
        fallback={{
          href: `${programHref(slug, session.season)}#${sessionAnchor(session.date)}`,
          label: `${PROGRAMS[slug].label} ${session.season}`,
        }}
      />
      <article className="mt-5 grid grid-cols-1 gap-4 max-sm:mt-4">
        <OpenedSession
          slug={slug}
          session={session}
          tracks={seasonTracks([session])}
          now={todayInKorea()}
          memberId={memberId}
          onChange={setSession}
        />
      </article>
    </>
  );
}
