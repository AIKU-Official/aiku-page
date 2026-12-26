"use client";

import clsx from "clsx";
import Link from "next/link";

import { getMemberProjects } from "@/actions/projects";
import { MainSection } from "@/components/profile/MainSection";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { pillClassName } from "@/components/ui/Pill";
import { RankPill } from "@/components/ui/ranks";
import { useMemberAccount } from "@/lib/auth/member";
import { useSignedInData } from "@/lib/auth/signed-in-data";

/**
 * The projects on a member's profile, from the project records. Projects are for
 * members, so they are not part of the profile that is sent to everyone: they
 * load here once the viewer is known to be signed in, and a visitor sees nothing.
 */
export function ProjectList({ memberId }: { memberId: string }) {
  const viewer = useMemberAccount()?.member?.id ?? null;
  const [state] = useSignedInData(
    viewer,
    (token) => getMemberProjects(token, memberId),
    `profile projects ${memberId}`,
  );
  if (!viewer || state.status === "loading") return null;
  if (state.status === "ready" && !state.data.length) return null;
  return (
    <MainSection title="Projects">
      {state.status === "error" ? (
        <ErrorNotice>{state.message}</ErrorNotice>
      ) : (
        <ul className="divide-y divide-soft-line border-y border-soft-line">
          {state.data.map((project) => (
            <li key={project.id}>
              <Link
                href={`/projects/${project.id}`}
                prefetch={false}
                className="group flex flex-wrap items-baseline gap-x-3 gap-y-1 py-4"
              >
                <span className="w-16 shrink-0 text-small text-muted tabular-nums">
                  {project.season}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-ink underline-offset-4 group-hover:underline">
                    {project.title}
                  </span>
                  {project.oneLine ? (
                    <span className="mt-0.5 block text-small text-muted">{project.oneLine}</span>
                  ) : null}
                </span>
                {project.awardRank ? <RankPill rank={project.awardRank} /> : null}
                {project.role === "leader" ? (
                  <span className={clsx(pillClassName, "bg-surface-soft text-body")}>팀장</span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </MainSection>
  );
}
