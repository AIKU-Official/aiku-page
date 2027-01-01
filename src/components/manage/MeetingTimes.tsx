"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { ManageButton } from "@/components/edit/ManageButton";
import { useCan } from "@/lib/ops/client";
import { type Meetings, meetingTime, PERIODS } from "@/lib/studio/meetings";
import { PROGRAM_SLUGS, PROGRAMS } from "@/lib/studio/programs";

const MeetingsEditor = dynamic(() =>
  import("./MeetingsEditor").then((module) => module.MeetingsEditor),
);

/** When the regular activities meet, in the breaks and in the terms, and the pencil that changes it. */
export function MeetingTimes({ meetings }: { meetings: Meetings }) {
  const router = useRouter();
  const mayWrite = useCan()("sessions:write");
  const [open, setOpen] = useState(false);
  return (
    <section aria-labelledby="meetings" className="mt-14 max-sm:mt-10">
      <div className="flex items-center gap-2">
        <h3 id="meetings" className="text-subheading text-ink">
          정기 활동 시간
        </h3>
        {mayWrite ? (
          <ManageButton kind="edit" label="정기 활동 시간 수정" onClick={() => setOpen(true)} />
        ) : null}
      </div>
      <ul className="mt-4 divide-y divide-soft-line border-y border-line">
        {PROGRAM_SLUGS.map((slug) => {
          const { kind, label } = PROGRAMS[slug];
          return (
            <li key={slug} className="flex flex-wrap items-center gap-x-6 gap-y-1 py-4">
              <span className="w-44 font-semibold text-ink max-sm:w-full">{label}</span>
              {PERIODS.map(({ period, label: when }) => {
                const meeting = meetings[kind]?.[period];
                return (
                  <span
                    key={period}
                    className="w-56 text-small text-muted tabular-nums max-sm:w-full"
                  >
                    <span className="mr-2 font-semibold text-body">{when}</span>
                    {meeting ? meetingTime(meeting) : "진행하지 않음"}
                  </span>
                );
              })}
            </li>
          );
        })}
      </ul>
      {open ? (
        <MeetingsEditor
          meetings={meetings}
          onSaved={router.refresh}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </section>
  );
}
