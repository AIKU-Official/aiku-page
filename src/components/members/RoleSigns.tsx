import clsx from "clsx";

import { IconNote } from "@/components/ui/IconNote";
import {
  BankIcon,
  CodeIcon,
  GraduationCapIcon,
  HandshakeIcon,
  KeyIcon,
  MegaphoneIcon,
  PlanIcon,
  UserPlusIcon,
} from "@/components/ui/icons";
import {
  type HeldPosition,
  type PositionTitle,
  SHOWN_POSITION_TITLES,
} from "@/lib/members/positions";
import { ACCESS_LABELS, type GivenAccess } from "@/lib/members/roster-edits";

/** The titles that are worn as a pill; every other one is a sign beside the name. */
export const isPillTitle = (title: PositionTitle) => SHOWN_POSITION_TITLES.includes(title);

const TITLE_ICONS: Partial<Record<PositionTitle, typeof KeyIcon>> = {
  기획부장: PlanIcon,
  재정총무부장: BankIcon,
  대외협력부장: HandshakeIcon,
  홍보전략부장: MegaphoneIcon,
  기술학술부장: GraduationCapIcon,
};
const ACCESS_ICONS: Record<GivenAccess, typeof KeyIcon> = {
  root: CodeIcon,
  president: KeyIcon,
  tech: GraduationCapIcon,
  recruiting: UserPlusIcon,
};

const ICON_CLASS = "size-[1.125rem] text-muted";
const SIGN_CLASS = "-my-1.5 shrink-0 px-0.5!";

/** The icon of a position that has no pill, in neutral grey. */
export function TitleIcon({ title, className }: { title: PositionTitle; className?: string }) {
  const Icon = TITLE_ICONS[title];
  return Icon ? <Icon className={clsx(ICON_CLASS, className)} /> : null;
}

/** What the signs beside a member's name say, for the label of the control they are in. */
export const roleSignTexts = (titles: PositionTitle[], access?: GivenAccess): string[] => [
  ...titles.filter((title) => !isPillTitle(title)),
  ...(access ? [ACCESS_LABELS[access]] : []),
];

/**
 * The signs beside a member's name on the officers' roster: a position other than 회장
 * and 부회장, and rights held apart from a position, all in neutral grey. Each says what
 * it is on hover.
 */
export function RoleSigns({ titles, access }: { titles: PositionTitle[]; access?: GivenAccess }) {
  const AccessIcon = access ? ACCESS_ICONS[access] : null;
  return (
    <>
      {titles
        .filter((title) => !isPillTitle(title))
        .map((title) => (
          <IconNote key={title} text={title} className={SIGN_CLASS}>
            <TitleIcon title={title} />
          </IconNote>
        ))}
      {access && AccessIcon ? (
        <IconNote text={ACCESS_LABELS[access]} className={SIGN_CLASS}>
          <AccessIcon className={ICON_CLASS} />
        </IconNote>
      ) : null}
    </>
  );
}

/**
 * The departments a member heads or headed, beside their name where everyone sees it
 * (Members and the profile): each says "8기 기획부장" on hover. Rights are never shown there.
 */
export function HeadSigns({ headOf }: { headOf: HeldPosition[] }) {
  return headOf.map(({ generation, title }) => (
    // Above the button that covers a whole card, so it can be hovered.
    <IconNote
      key={`${generation} ${title}`}
      text={`${generation} ${title}`}
      className={clsx(SIGN_CLASS, "relative z-10")}
    >
      <TitleIcon title={title} />
    </IconNote>
  ));
}
