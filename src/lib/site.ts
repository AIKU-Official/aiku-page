import {
  DASHBOARD_HREF,
  MOMENTUM_LABEL,
  MOMENTUM_PROGRAMS,
  programHref,
  PROGRAMS,
  type ProgramSlug,
} from "@/lib/studio/programs";

export const siteName = "AIKU";
/**
 * The site's one public address. Search engines, link previews and the sitemap
 * use it whichever host served the page; aiku-page.vercel.app keeps working for
 * the printed QR codes but points search engines here.
 */
export const siteOrigin = "https://aiku.kr";
export const siteTitle = "AIKU | 고려대학교 딥러닝 학회";
export const siteDescription = "고려대학교 딥러닝 학회 AIKU 공식 웹사이트입니다.";
export const siteOgDescription =
  "지식 공유와 프로젝트를 통해 함께 성장하는 고려대학교 딥러닝 학회 AIKU";
export const themeColor = "#21D081";

export type NavItem = {
  href: string;
  label: string;
  prefetch?: boolean;
  /** Secondary link (login), shown apart from the main menu. */
  utility?: boolean;
  /** Extra paths on which this item is shown as the current page. */
  alsoActiveOn?: string[];
  /** Current only on this exact path, not on the pages under it. */
  exact?: boolean;
  /**
   * A program's colour scope (globals.css): its selected state takes that
   * colour ("" for Seminar, the AIKU green). Other items select in grey.
   */
  accent?: string;
};

/**
 * A menu item that opens a short list instead of a page (Momentum: Junior,
 * Senior); current while one of its pages is. `short` is each item's name in
 * that list, its full `label` in the phone menu, where the list is shown open.
 */
export type NavGroup = {
  label: string;
  accent?: string;
  items: (NavItem & { short: string })[];
};

export type NavEntry = NavItem | NavGroup;

export const isNavGroup = (entry: NavEntry): entry is NavGroup => "items" in entry;

/** Each Momentum's name in the Momentum menu. */
const MOMENTUM_SHORT: Record<(typeof MOMENTUM_PROGRAMS)[number], string> = {
  "junior-momentum": "Junior",
  "senior-momentum": "Senior",
};

const programItem = (slug: ProgramSlug): NavItem => ({
  href: programHref(slug),
  label: PROGRAMS[slug].label,
  prefetch: false,
  accent: PROGRAMS[slug].tone.scope,
});

/** For members only, so in their menus and not in a visitor's. */
const PROJECTS: NavItem = { href: "/projects", label: "Projects", prefetch: false };

export const navItems: NavItem[] = [
  { href: "/about", label: "About" },
  { href: "/activities", label: "Activity" },
  { href: "/aikuthon", label: "AIKUTHON" },
  { href: "/members", label: "Members" },
  { href: "/news", label: "News" },
  { href: "/publications", label: "Publications" },
  { href: "/contact", label: "Contact" },
  {
    href: "/login",
    label: "Login",
    prefetch: false,
    utility: true,
    alsoActiveOn: ["/admin", "/manage", "/recruiting"],
  },
];

/** A visitor's menu with Projects, for a member who does not use the Dashboard (OB). */
export const memberNavItems: NavItem[] = navItems.flatMap((item) =>
  item.href === "/aikuthon" ? [PROJECTS, item] : [item],
);

/**
 * The menu for a member who may use the Dashboard (주니어, 시니어, 활동 OB): the
 * society's own programs first, then the shared pages. Replaces the public
 * menu as soon as such a member is signed in; Members, News, Publications and
 * Contact move to the footer (studioFooterItems).
 */
export const studioNavItems: NavEntry[] = [
  { href: DASHBOARD_HREF, label: "Dashboard", prefetch: false, exact: true },
  programItem("deepintodeep"),
  {
    label: MOMENTUM_LABEL,
    accent: PROGRAMS["senior-momentum"].tone.scope,
    items: MOMENTUM_PROGRAMS.map((slug) => ({
      ...programItem(slug),
      short: MOMENTUM_SHORT[slug],
    })),
  },
  programItem("seminar"),
  PROJECTS,
  { href: "/aikuthon", label: "AIKUTHON" },
];

/** The shared pages a signed-in member reaches from the footer instead (FooterPages). */
export const studioFooterItems: NavItem[] = [
  { href: "/members", label: "Members" },
  { href: "/news", label: "News" },
  { href: "/publications", label: "Publications" },
  { href: "/contact", label: "Contact" },
];

export const instagramUrl = "https://www.instagram.com/aiku__official/";

/**
 * Who built this site, named with their GitHub accounts at the foot of every page.
 * The generation finds each on the roster, for their name card (getSiteDevelopers).
 */
export const siteDevelopers = [
  { name: "이찬", generation: "7기", github: "ChanLumerico" },
  { name: "장서현", generation: "6기", github: "rrrref" },
];

export const contactChannels = [
  {
    label: "GitHub",
    name: "AIKU-Official",
    description: "프로젝트 저장소와 코드 기록",
    href: "https://github.com/AIKU-Official",
  },
  {
    label: "Instagram",
    name: "@aiku__official",
    description: "모집 공지와 활동 소식",
    href: instagramUrl,
  },
  {
    label: "KakaoTalk",
    name: "AIKU 카카오톡 채널",
    description: "카카오톡 채널을 통한 공지와 문의",
    href: "https://pf.kakao.com/_aeDuG",
  },
  {
    label: "Email",
    name: "ku.deepintodeep@gmail.com",
    description: "공식 문의 메일",
    href: "mailto:ku.deepintodeep@gmail.com",
  },
];
