"use client";

import clsx from "clsx";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { noticeCardClassName } from "@/components/ui/Notice";
import { useMemberAccount } from "@/lib/auth/member";
import { isAdminPath, returnTo } from "@/lib/auth/return-to";

import { SignedInAccount } from "./SignedInAccount";
import { SignInForm } from "./SignInForm";
import { useSignIn } from "./use-sign-in";

/** Whether an admin was already sent on to their page, so that a browser that keeps no cookie is not sent round. */
let sentOn = false;

/** `next`: a path on this site to go back to once signed in (safeReturnPath). */
export function MemberLogin({ error, next }: { error?: string; next?: string }) {
  const account = useMemberAccount({ eager: true });
  const signIn = useSignIn({ next, failed: Boolean(error) });
  const router = useRouter();

  // An admins' page opens once the server has set their admin session, which comes
  // a moment after signing in: then they are taken there without another press.
  const adminNext = next && isAdminPath(next) ? next : null;
  const admin = Boolean(account?.admin);
  useEffect(() => {
    if (!adminNext || !admin || sentOn) return;
    sentOn = true;
    returnTo(router, adminNext);
  }, [adminNext, admin, router]);

  return (
    <div className={clsx(noticeCardClassName, "gap-5")}>
      {account ? (
        <SignedInAccount account={account} next={next} signIn={signIn} />
      ) : (
        <SignInForm ready={account === null} signIn={signIn} />
      )}
    </div>
  );
}
