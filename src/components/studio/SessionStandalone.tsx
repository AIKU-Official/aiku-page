"use client";

import { useRouter } from "next/navigation";

import { getProgramSession } from "@/actions/studio";
import { BackLink } from "@/components/navigation/BackLink";
import { usePageTitle } from "@/lib/navigation/use-page-title";
import { sessionName, sessionPlace } from "@/lib/studio/program-page";
import { programHref, PROGRAMS, type ProgramSlug } from "@/lib/studio/programs";
import type { ProgramSession } from "@/lib/studio/types";
import { useToday } from "@/lib/time/use-today";

import { OpenedSession } from "./OpenedSession";
import { StudioGate } from "./StudioGate";
import { useChangedSessions } from "./use-changed-sessions";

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
      {(session, _, reload) => <SessionPage slug={slug} loaded={session} reload={reload} />}
    </StudioGate>
  );
}

function SessionPage({
  slug,
  loaded,
  reload: readAgain,
}: {
  slug: ProgramSlug;
  loaded: ProgramSession;
  reload: () => Promise<void>;
}) {
  const router = useRouter();
  const {
    sessions: [session],
    change,
    reload,
  } = useChangedSessions([loaded], readAgain);
  const today = useToday();
  // "26-2 Seminar 15회 · AIKU Dashboard"
  usePageTitle(`${sessionName(slug, session)} · AIKU Dashboard`);
  const onEdited = async (removed: boolean) => {
    if (removed) return router.replace(programHref(slug, session.season));
    await reload();
  };
  return (
    <>
      <BackLink
        fallback={{
          href: sessionPlace(slug, session),
          label: `${PROGRAMS[slug].label} ${session.season}`,
        }}
      />
      <article className="mt-5 grid grid-cols-1 gap-4 max-sm:mt-4">
        <OpenedSession
          slug={slug}
          session={session}
          now={today}
          onChange={change}
          onEdited={onEdited}
        />
      </article>
    </>
  );
}
