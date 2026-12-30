"use client";

import { SiteNavLink } from "@/components/navigation/SiteNavLink";
import { useMemberAccount } from "@/lib/auth/member";
import { studioFooterItems } from "@/lib/site";

/** The footer's links: the official channels, and the pages before them. */
export const footerLinkClassName =
  "text-small font-medium text-muted transition-colors hover:text-ink";

/**
 * Members, News, Publications and Contact at the head of the footer's links,
 * for a member signed in to the Dashboard: their header menu leaves these out
 * (`studioNavItems`) to make room for the programs. Visitors keep them in the
 * header, so they are not here.
 */
export function FooterPages() {
  const account = useMemberAccount();
  if (!account?.member?.insider) return null;
  return (
    <>
      {studioFooterItems.map((item) => (
        <li key={item.href}>
          <SiteNavLink href={item.href} className={footerLinkClassName}>
            {item.label}
          </SiteNavLink>
        </li>
      ))}
      <li aria-hidden="true" className="h-3.5 w-px bg-line" />
    </>
  );
}
