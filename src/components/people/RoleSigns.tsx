import clsx from "clsx";

import { IconNote } from "@/components/ui/IconNote";
import {
  BankIcon,
  CodeIcon,
  GlobeIcon,
  GraduationCapIcon,
  HandshakeIcon,
  KeyIcon,
  MegaphoneIcon,
  PlanIcon,
  UserIcon,
} from "@/components/ui/icons";
import { accessLabel, type AccessLevel } from "@/lib/access/rights";
import {
  type DepartmentLead,
  type HeldPosition,
  isDepartmentLead,
  positionLabel,
} from "@/lib/members/positions";

const TITLE_ICONS: Record<DepartmentLead, typeof KeyIcon> = {
  기획집행부장: PlanIcon,
  재정총무부장: BankIcon,
  대외협력부장: HandshakeIcon,
  홍보전략부장: MegaphoneIcon,
  기술학술부장: GraduationCapIcon,
};
const ACCESS_ICONS: Record<AccessLevel, typeof KeyIcon> = {
  external: GlobeIcon,
  general: UserIcon,
  root: CodeIcon,
  presidency: KeyIcon,
  tech: GraduationCapIcon,
};

const ICON_CLASS = "size-[1.125rem] text-muted";
const SIGN_CLASS = "-my-1.5 shrink-0 px-0.5!";
// Above the button that covers a whole card, so it can be hovered.
const PUBLIC_SIGN_CLASS = clsx(SIGN_CLASS, "relative z-10");

/** The icon of a department's lead, in neutral grey. */
export function TitleIcon({ title, className }: { title: DepartmentLead; className?: string }) {
  const Icon = TITLE_ICONS[title];
  return <Icon className={clsx(ICON_CLASS, className)} />;
}

/** The icon of a right, in neutral grey. */
export function AccessIcon({ level }: { level: AccessLevel }) {
  const Icon = ACCESS_ICONS[level];
  return <Icon className={clsx(ICON_CLASS, "shrink-0")} />;
}

/** The departments led, each as its icon that says which generation's on hover. */
function LeadSigns({ positions, className }: { positions: HeldPosition[]; className: string }) {
  return positions.map(({ generation, title }) =>
    isDepartmentLead(title) ? (
      <IconNote
        key={`${generation} ${title}`}
        text={positionLabel({ generation, title })}
        className={className}
      >
        <TitleIcon title={title} />
      </IconNote>
    ) : null,
  );
}

/** What the signs beside a member's name say, for the label of the control they are in. */
export const roleSignTexts = (positions: HeldPosition[], access?: AccessLevel): string[] => [
  ...positions.filter(({ title }) => isDepartmentLead(title)).map(positionLabel),
  ...(access ? [accessLabel(access)] : []),
];

/**
 * The signs beside a member's name on the officers' pages: the departments they lead, led or
 * lead next, and rights held apart from a position, all in neutral grey. Each says what it is
 * on hover, "9기 기술학술부장".
 */
export function RoleSigns({
  positions,
  access,
}: {
  positions: HeldPosition[];
  access?: AccessLevel;
}) {
  const AccessIcon = access ? ACCESS_ICONS[access] : null;
  return (
    <>
      <LeadSigns positions={positions} className={SIGN_CLASS} />
      {access && AccessIcon ? (
        <IconNote text={accessLabel(access)} className={SIGN_CLASS}>
          <AccessIcon className={ICON_CLASS} />
        </IconNote>
      ) : null}
    </>
  );
}

/**
 * The signs of a member wherever everyone sees them (beside the name on Members and the name
 * cards, after the pills on the profile): the departments they lead or led, "8기 기획집행부장" on hover, and the root's rights.
 * Rights given to anyone else apart from a position are not shown there.
 */
export function MemberSigns({ member }: { member: { leadOf: HeldPosition[]; isRoot: boolean } }) {
  const RootIcon = ACCESS_ICONS.root;
  return (
    <>
      <LeadSigns positions={member.leadOf} className={PUBLIC_SIGN_CLASS} />
      {member.isRoot ? (
        <IconNote text={accessLabel("root")} className={PUBLIC_SIGN_CLASS}>
          <RootIcon className={ICON_CLASS} />
        </IconNote>
      ) : null}
    </>
  );
}
