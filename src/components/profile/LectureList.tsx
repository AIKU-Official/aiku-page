"use client";

import { RecordList, RecordRow } from "@/components/profile/RecordRow";
import { useMemberAccount } from "@/lib/auth/member";
import type { ProfileLecture } from "@/lib/profile/profile";
import { programHref } from "@/lib/studio/programs";
import { sessionAnchor } from "@/lib/studio/timeline";

/**
 * The DeepIntoDeep lectures on a profile. Each opens its session in AIKU
 * Studio, which only Studio members can see, so for anyone else the entries
 * are plain text rather than links that lead to a sign-in notice.
 */
export function LectureList({ lectures }: { lectures: ProfileLecture[] }) {
  const studio = Boolean(useMemberAccount()?.member?.insider);
  return (
    <RecordList>
      {lectures.map((lecture) => (
        <RecordRow
          key={`${lecture.season}-${lecture.number}`}
          when={lecture.season}
          title={lecture.topic}
          below={`${lecture.number} 강의`}
          href={
            studio
              ? `${programHref("deepintodeep", lecture.season)}#${sessionAnchor(lecture.date)}`
              : undefined
          }
        />
      ))}
    </RecordList>
  );
}
