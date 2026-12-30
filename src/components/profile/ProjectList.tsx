"use client";

import { getMemberProjects } from "@/actions/projects";
import { MainSection } from "@/components/profile/MainSection";
import { RecordList, RecordRow } from "@/components/profile/RecordRow";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { Pill } from "@/components/ui/Pill";
import { RankPill } from "@/components/ui/ranks";
import { useMemberAccount } from "@/lib/auth/member";
import { useSignedInData } from "@/lib/auth/signed-in-data";

/**
 * The projects on a member's profile, from the project records. Projects are for
 * members, so they are not part of the profile that is sent to everyone: they
 * load here once the viewer is known to be signed in, and a visitor sees nothing.
 */
export function ProjectList({ memberId }: { memberId: string }) {
  const member = useMemberAccount()?.member;
  const viewer = member?.insider ? member.id : null;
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
        <RecordList>
          {state.data.map((project) => (
            <RecordRow
              key={project.id}
              when={project.season}
              title={project.title}
              below={project.oneLine}
              href={`/projects/${project.id}`}
            >
              {project.awardRank ? <RankPill rank={project.awardRank} /> : null}
              {project.role === "leader" ? <Pill>팀장</Pill> : null}
            </RecordRow>
          ))}
        </RecordList>
      )}
    </MainSection>
  );
}
