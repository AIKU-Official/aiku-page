"use client";

import { useEffect, useState, type ReactNode } from "react";

import { getProfileForViewer } from "@/actions/profile";
import { CenterPeek } from "@/components/ui/CenterPeek";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { Loading } from "@/components/ui/Loading";
import type { ProfilePage } from "@/lib/profile/repository";

import { ProfileContent } from "./ProfileContent";

type State =
  | { status: "loading" }
  | { status: "ready"; page: ProfilePage }
  | { status: "error"; message: string };

/** A profile opened over the current page: public ones, and any for an admin. */
export function ProfileModal({
  memberId,
  onClose,
  origin,
  face,
}: {
  memberId: string;
  onClose: () => void;
  /** The member card this opens from; the panel unfolds out of it. */
  origin?: () => DOMRect | null | undefined;
  /** That card's content, shown at the start so the panel begins as the card. */
  face?: ReactNode;
}) {
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    void getProfileForViewer(memberId).then((result) => {
      if (cancelled) return;
      setState(
        result.ok
          ? { status: "ready", page: result.data }
          : { status: "error", message: result.message },
      );
    });
    return () => {
      cancelled = true;
    };
  }, [memberId]);

  return (
    <CenterPeek
      label="학회원 프로필"
      onClose={onClose}
      origin={origin}
      expandHref={`/members/${memberId}`}
      className="relative p-12 max-lg:p-8 max-sm:p-5 max-sm:pt-14"
    >
      {face ? (
        <div
          data-peek-origin-only
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0"
        >
          {face}
        </div>
      ) : null}
      <div {...(face ? { "data-peek-panel-only": "" } : {})}>
        {state.status === "ready" ? (
          <ProfileContent {...state.page} />
        ) : state.status === "error" ? (
          // Clear of the round buttons at the panel's top.
          <ErrorNotice className="mt-10">{state.message}</ErrorNotice>
        ) : (
          <Loading className="py-16 text-center">프로필을 불러오는 중입니다…</Loading>
        )}
      </div>
    </CenterPeek>
  );
}
