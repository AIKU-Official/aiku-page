"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { useMemberAccount } from "@/lib/auth/member";
import { DASHBOARD_HREF } from "@/lib/studio/programs";

/**
 * On the public home: a member who may use Studio (주니어, 시니어, 활동 OB)
 * is taken to the Dashboard, their home on the site. Everyone else stays.
 */
export function StudioRedirect() {
  const account = useMemberAccount();
  const router = useRouter();
  const studio = Boolean(account?.member?.insider);
  useEffect(() => {
    if (studio) router.replace(DASHBOARD_HREF);
  }, [studio, router]);
  return null;
}
