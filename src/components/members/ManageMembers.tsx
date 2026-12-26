"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { ManageButton } from "@/components/edit/ManageButton";
import { useCan } from "@/lib/ops/client";

// Downloaded only by those who open them; the pages themselves are for everyone.
const MemberEditor = dynamic(() => import("./MemberEditor").then((module) => module.MemberEditor));
const NewMembersEditor = dynamic(() =>
  import("./NewMembersEditor").then((module) => module.NewMembersEditor),
);
const GenerationEditor = dynamic(() =>
  import("./GenerationEditor").then((module) => module.GenerationEditor),
);

/** The pencil by a member's name on their profile. */
export function ManageMember({
  id,
  name,
  onSaved,
  onRemoved,
}: {
  id: string;
  name: string;
  /** Reads again what shows the member, besides the page itself. */
  onSaved?: () => void;
  onRemoved?: () => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  if (!useCan()("members:write")) return null;
  return (
    <>
      <ManageButton kind="edit" label={`${name} 수정`} onClick={() => setOpen(true)} />
      {open ? (
        <MemberEditor
          id={id}
          name={name}
          onSaved={() => {
            onSaved?.();
            router.refresh();
          }}
          onRemoved={() => {
            if (onRemoved) onRemoved();
            else router.replace("/members");
            router.refresh();
          }}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

/** The directory's "+", or with `generation` the pencil of one generation. */
export function ManageRoster({
  generations,
  generation,
}: {
  /** The numbers of the generations, newest first. */
  generations: number[];
  generation?: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const newest = generations[0] ?? 0;
  const can = useCan()("members:write");
  // Further back everyone is OB, and one person's grade is changed on their profile.
  if (!can || (generation !== undefined && newest - generation > 2)) return null;
  const shared = { newest, onSaved: router.refresh, onClose: () => setOpen(false) };
  return (
    <>
      <ManageButton
        kind={generation === undefined ? "add" : "edit"}
        label={generation === undefined ? "학회원 추가" : `${generation}기 등급 바꾸기`}
        onClick={() => setOpen(true)}
      />
      {!open ? null : generation === undefined ? (
        <NewMembersEditor generations={generations} {...shared} />
      ) : (
        <GenerationEditor generation={generation} {...shared} />
      )}
    </>
  );
}
