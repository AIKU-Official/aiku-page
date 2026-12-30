"use client";

import clsx from "clsx";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { ThemeChoices, themeMenuPanelClassName } from "@/components/layout/ThemeSwitch";
import { Avatar } from "@/components/ui/Avatar";
import { useDismiss } from "@/components/ui/use-dismiss";
import type { MemberAccount } from "@/lib/auth/member-account";
import { signOut } from "@/lib/auth/sign-out";
import { startTrail } from "@/lib/navigation/trail";

import { headerMenuPanelClassName, headerMenuItemClassName as itemClassName } from "./header-menu";

/**
 * Signed-in replacement for the header's Login link, a line between its parts: 프로필;
 * 운영자 (for roots, 회장 and 부회장), 관리자 (for roots) and 리크루팅 (for whoever works on
 * it); the screen theme; and 로그아웃, which goes to the home page. On wide screens the
 * picture opens a small menu; in the phone menu the items are listed directly.
 */
export function AccountMenu({
  account,
  onNavigate,
}: {
  account: MemberAccount;
  onNavigate: () => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useDismiss(open, setOpen, rootRef);

  // A part the member has no page of is left out, and its line with it.
  const parts = [
    [{ href: "/profile", label: "프로필", shown: true }],
    [
      { href: "/manage", label: "운영자", shown: account.admin },
      { href: "/admin", label: "관리자", shown: account.root },
      { href: "/recruiting", label: "리크루팅", shown: account.recruiting },
    ],
  ]
    .map((pages) => pages.filter((page) => page.shown))
    .filter((pages) => pages.length > 0);

  const close = () => {
    setOpen(false);
    onNavigate();
  };

  // Signing out leads to the home page, a new trail: the page it was on may be
  // for members only, and would only ask to sign in again.
  const leave = async () => {
    close();
    startTrail("/");
    router.replace("/");
    await signOut();
  };

  return (
    <div ref={rootRef} className="relative max-lg:grid max-lg:gap-1">
      <button
        type="button"
        aria-label="계정 메뉴"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex cursor-pointer items-center rounded-full transition-shadow hover:shadow-[0_0_0_3px_var(--color-green-100)] focus-visible:shadow-[0_0_0_3px_var(--color-green-100)] focus-visible:outline-none max-lg:hidden"
      >
        <Avatar name={account.name} src={account.avatarUrl} className="size-9 text-[0.9375rem]" />
      </button>

      <div className="hidden items-center gap-3 px-3 py-2 max-lg:flex">
        <Avatar name={account.name} src={account.avatarUrl} className="size-10" />
        <span className="min-w-0">
          <span className="block truncate font-semibold text-ink">{account.name}</span>
          {(account.email ?? account.loginId) ? (
            <span className="block truncate text-small text-muted">
              {account.email ?? account.loginId}
            </span>
          ) : null}
        </span>
      </div>

      <div
        role="menu"
        className={clsx(headerMenuPanelClassName, themeMenuPanelClassName, !open && "lg:hidden")}
      >
        {parts.map((pages, index) => (
          <div
            key={pages[0].href}
            role="group"
            className={clsx(
              "grid max-lg:gap-1",
              index > 0 && "mt-0.5 border-t border-line pt-0.5 max-lg:mt-2 max-lg:pt-2",
            )}
          >
            {pages.map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                role="menuitem"
                onClick={() => {
                  // The account menu is site navigation: each page starts a new trail.
                  startTrail(href);
                  close();
                }}
                className={clsx(itemClassName, "text-body hover:bg-surface-soft hover:text-ink")}
              >
                {label}
              </Link>
            ))}
          </div>
        ))}
        <ThemeChoices className="my-0.5 border-y border-line py-2.5 max-lg:my-2 max-lg:py-3 lg:px-1" />
        <button
          type="button"
          role="menuitem"
          onClick={leave}
          className={clsx(itemClassName, "cursor-pointer text-danger hover:bg-danger-soft")}
        >
          로그아웃
        </button>
      </div>
    </div>
  );
}
