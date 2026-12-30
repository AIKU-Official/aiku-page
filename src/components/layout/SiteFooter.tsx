import Image from "next/image";

import { AikuLogo } from "@/components/layout/AikuLogo";
import { CopyrightYear } from "@/components/layout/CopyrightYear";
import { footerLinkClassName, FooterPages } from "@/components/layout/FooterPages";
import { SiteNavLink } from "@/components/navigation/SiteNavLink";
import { PersonName } from "@/components/people/PersonName";
import { getSiteDevelopers, siteDevelopers } from "@/lib/members/site-developers";
import { contactChannels } from "@/lib/site";
import { todayInKorea } from "@/lib/time/days";

const footerChannels = contactChannels.filter((channel) =>
  ["GitHub", "Instagram"].includes(channel.label),
);

// Logo heights are inline so the logos keep their size even before the
// stylesheet applies. They shrink with the viewport so all three logos fit on
// one row on phones, and reach the desktop size from about 480px up.
const aikuLogoHeight = "clamp(20px, 5.4vw, 26px)";

// Official affiliation logos, shown as provided by the university (in the dark
// theme turned over by `logo-reverse`, so they read light on the dark page).
// `width` and `height` are the file's own.
const affiliations = [
  {
    name: "고려대학교",
    href: "https://www.korea.ac.kr",
    src: "/assets/globalsymbol_eng2_large.gif",
    width: 863,
    height: 284,
    displayHeight: "clamp(26px, 7.2vw, 36px)",
  },
  {
    name: "고려대학교 정보대학",
    href: "https://info.korea.ac.kr",
    src: "/assets/ku-informatics-logo.svg",
    // Slightly taller than the other logo: its small text needs it to match visually.
    width: 184,
    height: 55,
    displayHeight: "clamp(29px, 8vw, 40px)",
  },
];

export async function SiteFooter() {
  // Without the roster they are named all the same: the footer must not fail a page.
  const developers = await getSiteDevelopers().catch(() => null);
  return (
    <footer className="border-t border-soft-line">
      <div className="site-container grid gap-10 py-14 max-sm:gap-6 max-sm:py-8">
        <div className="flex items-center justify-between gap-8 max-lg:flex-col max-lg:items-start">
          <div className="flex items-center gap-7 max-sm:gap-3">
            <SiteNavLink href="/" aria-label="AIKU 홈으로 이동" className="shrink-0">
              <AikuLogo style={{ width: "auto", height: aikuLogoHeight }} className="block" />
            </SiteNavLink>
            <span aria-hidden="true" className="h-8 w-px shrink-0 bg-line max-sm:h-6" />
            <ul className="flex items-center gap-6 max-sm:gap-3" aria-label="소속">
              {affiliations.map((affiliation) => (
                <li key={affiliation.name}>
                  <a
                    href={affiliation.href}
                    target="_blank"
                    rel="noreferrer"
                    className="block opacity-90 logo-reverse transition-opacity hover:opacity-100"
                  >
                    <Image
                      src={affiliation.src}
                      alt={affiliation.name}
                      width={affiliation.width}
                      height={affiliation.height}
                      sizes="134px"
                      unoptimized={affiliation.src.endsWith(".svg")}
                      style={{ width: "auto", height: affiliation.displayHeight }}
                      className="block"
                    />
                  </a>
                </li>
              ))}
            </ul>
          </div>
          {/* On phones closer together the narrower the screen, so that a member's stay on one line. */}
          <ul
            className="flex flex-wrap items-center gap-x-5 gap-y-2 max-sm:gap-x-[clamp(0.5rem,17vw-54px,1.25rem)]"
            aria-label="공식 채널"
          >
            <FooterPages />
            {footerChannels.map((channel) => (
              <li key={channel.label}>
                <a
                  href={channel.href}
                  target="_blank"
                  rel="noreferrer"
                  className={footerLinkClassName}
                >
                  {channel.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex justify-between gap-4 border-t border-soft-line pt-6 text-small text-muted max-sm:flex-col max-sm:gap-1">
          <p>고려대학교 딥러닝 학회 AIKU</p>
          <p className="flex flex-wrap gap-x-4 gap-y-1">
            <SiteNavLink href="/privacy" className="transition-colors hover:text-ink">
              개인정보처리방침
            </SiteNavLink>
            <span>
              © <CopyrightYear built={todayInKorea().slice(0, 4)} /> AIKU. All rights reserved.
            </span>
          </p>
        </div>
        <div className="-mt-6 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs text-muted max-sm:-mt-3">
          <span>Developed by</span>
          {siteDevelopers.map(({ name, github }) => (
            <span key={github} className="flex items-baseline gap-1.5">
              <PersonName person={{ name, member: developers?.[github] ?? null }} />
              <a
                href={`https://github.com/${github}`}
                target="_blank"
                rel="noreferrer"
                className="underline-offset-4 transition-colors hover:text-ink hover:underline"
              >
                @{github}
              </a>
            </span>
          ))}
        </div>
      </div>
    </footer>
  );
}
