"use client";

import clsx from "clsx";
import Link from "next/link";

import { pillClassName } from "@/components/ui/Pill";
import { RankPill } from "@/components/ui/ranks";
import { useMemberAccount } from "@/lib/auth/member";
import type { ProfileProject } from "@/lib/members/profile";

/**
 * The projects on a profile. Each opens its page, which only members can see,
 * so for a visitor the entries are plain text, as the lectures are (LectureList).
 */
export function ProjectList({ projects }: { projects: ProfileProject[] }) {
  const member = Boolean(useMemberAccount()?.member);
  const row = "group flex flex-wrap items-baseline gap-x-3 gap-y-1 py-4";
  return (
    <ul className="divide-y divide-soft-line border-y border-soft-line">
      {projects.map((project) => {
        const body = (
          <>
            <span className="w-16 shrink-0 text-small text-muted tabular-nums">
              {project.season}
            </span>
            <span className="min-w-0 flex-1">
              <span
                className={clsx(
                  "block font-semibold text-ink",
                  member && "underline-offset-4 group-hover:underline",
                )}
              >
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
          </>
        );
        return (
          <li key={project.id}>
            {member ? (
              <Link href={`/projects/${project.id}`} prefetch={false} className={row}>
                {body}
              </Link>
            ) : (
              <div className={row}>{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
