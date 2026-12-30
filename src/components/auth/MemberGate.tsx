"use client";

import type { ReactNode } from "react";

import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { Loading } from "@/components/ui/Loading";
import { Notice } from "@/components/ui/Notice";
import { useMemberAccount } from "@/lib/auth/member";
import type { MemberAccount } from "@/lib/auth/member-account";
import { loginHref } from "@/lib/auth/return-to";
import { useSignedInData } from "@/lib/auth/signed-in-data";
import type { ActionResult } from "@/lib/result";

export type GateMember = NonNullable<MemberAccount["member"]>;

/** This page's address. Asked only once the account is known, which is in the browser. */
const currentAddress = () =>
  `${window.location.pathname}${window.location.search}${window.location.hash}`;

/**
 * What every page for members does before showing anything: checks who is
 * signed in, loads the page's data with their session, and otherwise says why
 * not. A signed-out visitor comes back to this page after signing in. The
 * server checks again.
 */
export function MemberGate<T>({
  load,
  keepAs,
  checking = "계정을 확인 중입니다…",
  loading,
  signedOut,
  allows,
  refused,
  frame,
  children,
}: {
  load: (accessToken: string) => Promise<ActionResult<T>>;
  /** See useSignedInData. */
  keepAs?: string;
  /** Said until the account is known. */
  checking?: string;
  /** "Dashboard를 불러오는 중입니다…" */
  loading: string;
  /** What a signed-out visitor is told. */
  signedOut: string;
  /** Which members may see the page; every member of the roster when not given. */
  allows?: (member: GateMember) => boolean;
  /** What an account that may not see it is told, and where it is led; by the account when it differs. */
  refused:
    | { text: string; action: { href: string; label: string } }
    | ((account: MemberAccount) => ReactNode);
  /** The layout around what stands in for the page, when the page brings its own. */
  frame?: (inPlace: ReactNode) => ReactNode;
  /** `reload` reads the data again in place, after an editor on the page saved. */
  children: (data: T, member: GateMember, reload: () => Promise<void>) => ReactNode;
}) {
  const account = useMemberAccount({ eager: true });
  const linked = account?.member ?? null;
  const member = linked && (!allows || allows(linked)) ? linked : null;
  const [state, , reload] = useSignedInData(member?.id, load, keepAs);

  if (member && state.status === "ready") return children(state.data, member, reload);

  const inPlace =
    account === undefined || (member && state.status === "loading") ? (
      <Loading>{account ? loading : checking}</Loading>
    ) : account === null ? (
      <Notice action={{ href: loginHref(currentAddress()), label: "로그인" }}>{signedOut}</Notice>
    ) : state.status === "error" ? (
      <ErrorNotice>{state.message}</ErrorNotice>
    ) : typeof refused === "function" ? (
      refused(account)
    ) : (
      <Notice action={refused.action}>{refused.text}</Notice>
    );
  return frame ? frame(inPlace) : inPlace;
}
