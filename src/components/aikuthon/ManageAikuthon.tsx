"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { ManageButton } from "@/components/edit/ManageButton";
import { useCan } from "@/lib/ops/client";

// Downloaded only by those who open it; the page itself is for everyone.
const AikuthonEditor = dynamic(() =>
  import("./AikuthonEditor").then((module) => module.AikuthonEditor),
);

/** The "+" of the list, or with `event` the pencil of one AIKUTHON; nothing for those who may not edit them. */
export function ManageAikuthon({ event = null }: { event?: { id: string; name: string } | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  if (!useCan()("aikuthons:write")) return null;
  return (
    <>
      <ManageButton
        kind={event ? "edit" : "add"}
        label={event ? `${event.name} 수정` : "AIKUTHON 추가"}
        onClick={() => setOpen(true)}
      />
      {open ? (
        <AikuthonEditor event={event} onSaved={router.refresh} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}
