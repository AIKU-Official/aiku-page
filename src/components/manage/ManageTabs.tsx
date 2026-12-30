"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { SiteNavLink } from "@/components/navigation/SiteNavLink";
import { filterChipClassName } from "@/components/ui/filter-chip";

const TABS = [
  { href: "/manage", label: "개요" },
  { href: "/manage/attendance", label: "출석부" },
  { href: "/manage/points", label: "활동 점수" },
  { href: "/manage/members", label: "회원" },
  { href: "/manage/access", label: "권한" },
  { href: "/manage/seasons", label: "시즌" },
];

/** The 운영자 pages in one row, which slides sideways on phones with the open one in sight. */
export function ManageTabs() {
  const pathname = usePathname();
  const row = useRef<HTMLElement>(null);
  useEffect(() => {
    const open = row.current?.querySelector<HTMLElement>("[aria-current]");
    if (!row.current || !open) return;
    row.current.scrollLeft = open.offsetLeft - (row.current.clientWidth - open.offsetWidth) / 2;
  }, [pathname]);
  return (
    <nav
      ref={row}
      aria-label="운영자 페이지"
      className="relative flex [scrollbar-width:none] gap-2 overflow-x-auto max-sm:-mx-4 max-sm:px-4"
    >
      {TABS.map(({ href, label }) => (
        <SiteNavLink
          key={href}
          href={href}
          prefetch={false}
          aria-current={pathname === href ? "page" : undefined}
          className={`${filterChipClassName(pathname === href)} shrink-0`}
        >
          {label}
        </SiteNavLink>
      ))}
    </nav>
  );
}
