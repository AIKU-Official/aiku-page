import clsx from "clsx";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Section } from "@/components/layout/Section";
import { SessionStandalone } from "@/components/studio/SessionStandalone";
import { sessionLabel } from "@/lib/studio/load-sessions";
import { isProgram, PROGRAMS, type ProgramSlug } from "@/lib/studio/programs";
import { idSchema } from "@/lib/validators";

/** Only programs whose sessions have their own page (PROGRAMS.sessionPage) answer here. */
const hasSessionPage = (program: string): program is ProgramSlug =>
  isProgram(program) && PROGRAMS[program].sessionPage;

export async function generateMetadata({
  params,
}: PageProps<"/dashboard/[program]/[session]">): Promise<Metadata> {
  const { program, session } = await params;
  if (!hasSessionPage(program) || !idSchema.safeParse(session).success) return {};
  // "26-2 Seminar 15회": the tab's name, and the back link's on the next page.
  const label = await sessionLabel(program, session);
  return {
    title: { absolute: `${label ?? PROGRAMS[program].label} · AIKU Dashboard` },
    robots: { index: false, follow: false },
  };
}

/** One program session on its own page; its content loads for Dashboard members only. */
export default async function SessionPage({ params }: PageProps<"/dashboard/[program]/[session]">) {
  const { program, session } = await params;
  if (!hasSessionPage(program) || !idSchema.safeParse(session).success) notFound();

  // The page takes the program's colour in place of the AIKU green.
  return (
    <div className={PROGRAMS[program].tone.scope}>
      <Section className="pt-8 max-lg:pt-8 max-sm:pt-5">
        {/* As wide as the opened panel: the site's width where talks stand side by side. */}
        <div className={clsx("site-container", !PROGRAMS[program].wide && "max-w-[840px]")}>
          <SessionStandalone slug={program} sessionId={session} />
        </div>
      </Section>
    </div>
  );
}
