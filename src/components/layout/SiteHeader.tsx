"use client";

import clsx from "clsx";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { AccountMenu } from "@/components/layout/AccountMenu";
import { AikuLogo } from "@/components/layout/AikuLogo";
import { NavMenu } from "@/components/layout/NavMenu";
import { ThemeSwitch } from "@/components/layout/ThemeSwitch";
import { useMemberAccount } from "@/lib/auth/member";
import { startTrail } from "@/lib/navigation/trail";
import { isNavGroup, type NavEntry, navItems, studioNavItems } from "@/lib/site";
import { DASHBOARD_HREF } from "@/lib/studio/programs";
import { useScrollLock } from "@/lib/ui/use-scroll-lock";
import { DESKTOP_QUERY } from "@/lib/ui/viewport";

import { isCurrent, navItemClassName } from "./header-menu";

const toggleBar =
  "mx-auto my-1 block h-0.5 w-[18px] rounded-full bg-ink transition-[translate,rotate,opacity]";

export function SiteHeader() {
  const pathname = usePathname();
  // Signed-in members get their picture and an account menu where "Login" would be.
  const account = useMemberAccount();

  // The menu is tied to the path it was opened on, so navigating closes it.
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const isOpen = openedOn === pathname;
  const closeNav = () => setOpenedOn(null);
  useScrollLock(isOpen);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenedOn(null);
      }
    };
    // Turned or widened to where the menu lies open in the header, there is none to close.
    const desktop = window.matchMedia(DESKTOP_QUERY);
    window.addEventListener("keydown", onKeyDown);
    desktop.addEventListener("change", closeNav);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      desktop.removeEventListener("change", closeNav);
    };
  }, [isOpen]);

  const renderLink = (entry: NavEntry) => {
    if (isNavGroup(entry)) {
      return <NavMenu key={entry.label} group={entry} pathname={pathname} onNavigate={closeNav} />;
    }
    const current = isCurrent(pathname, entry);
    return (
      <Link
        key={entry.href}
        href={entry.href}
        prefetch={entry.prefetch}
        aria-current={current ? "page" : undefined}
        onClick={() => {
          startTrail(entry.href);
          closeNav();
        }}
        className={navItemClassName({ current, accent: entry.accent, utility: entry.utility })}
      >
        {entry.label}
      </Link>
    );
  };

  return (
    <header
      className={clsx(
        // The blur sits on a pseudo-element: backdrop-filter on the header itself
        // would become the containing block of the fixed mobile menu and clip it.
        // The bottom line matches the footer's top line, so both panels meet the page the same way.
        // The shadow is always there, at the top of the page as well as after scrolling.
        "sticky top-0 z-20 flex min-h-(--header-height) items-center justify-between gap-6 border-b border-soft-line header-gutter shadow-(--shadow-header) before:absolute before:inset-0 before:-z-10 before:bg-surface/85 before:backdrop-blur-md",
      )}
    >
      <Link
        href={account?.member?.insider ? DASHBOARD_HREF : "/"}
        onClick={() => startTrail(account?.member?.insider ? DASHBOARD_HREF : "/")}
        className="inline-flex shrink-0 items-center"
        aria-label="AIKU 홈으로 이동"
      >
        <AikuLogo preload className="h-auto w-[84px] max-lg:w-[76px] max-sm:w-[68px]" />
      </Link>

      <button
        type="button"
        className="hidden size-10 rounded-control border border-line bg-surface transition-colors hover:bg-surface-soft max-lg:block max-sm:size-11"
        aria-label={isOpen ? "메뉴 닫기" : "메뉴 열기"}
        aria-expanded={isOpen}
        aria-controls="site-nav"
        onClick={() => setOpenedOn(isOpen ? null : pathname)}
      >
        <span className={clsx(toggleBar, isOpen && "translate-y-[6px] rotate-45")} />
        <span className={clsx(toggleBar, isOpen && "opacity-0")} />
        <span className={clsx(toggleBar, isOpen && "-translate-y-[6px] -rotate-45")} />
      </button>

      <nav
        id="site-nav"
        aria-label="주요 메뉴"
        className={clsx(
          "flex items-center gap-0.5",
          "max-lg:fixed max-lg:inset-x-0 max-lg:top-(--header-height) max-lg:bottom-0 max-lg:flex-col max-lg:items-stretch max-lg:gap-1 max-lg:overflow-y-auto max-lg:bg-surface max-lg:px-5 max-lg:pt-3 max-lg:pb-8",
          isOpen ? "max-lg:flex max-lg:motion-safe:animate-menu" : "max-lg:hidden",
        )}
      >
        {(account?.member?.insider ? studioNavItems : navItems.filter((item) => !item.utility)).map(
          renderLink,
        )}
        <span
          aria-hidden="true"
          className="mx-2 h-4 w-px bg-line max-lg:mx-0 max-lg:my-2 max-lg:h-px max-lg:w-full"
        />
        {account ? (
          // Signed-in members choose the screen theme in the account menu.
          <AccountMenu account={account} onNavigate={closeNav} />
        ) : (
          <>
            {navItems.filter((item) => item.utility).map(renderLink)}
            <ThemeSwitch />
          </>
        )}
      </nav>
    </header>
  );
}
