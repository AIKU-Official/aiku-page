"use client";

import clsx from "clsx";
import { useRouter } from "next/navigation";
import type { CSSProperties, Ref } from "react";

import { MemberNameLine } from "@/components/people/MemberNameLine";
import { MemberTags } from "@/components/people/MemberTags";
import { cardHoverBorderClassName, positionCardClassName } from "@/components/people/tones";
import { ProfileModal } from "@/components/profile/ProfileModal";
import { Avatar } from "@/components/ui/Avatar";
import { openableCardClassName } from "@/components/ui/openable-card";
import { useCardPeek } from "@/components/ui/use-card-peek";
import type { Member } from "@/lib/members/types";
import { storageFileUrl } from "@/lib/storage/file-url";

/**
 * A member of the directory. The card unfolds into their profile when the viewer may see
 * it (on phones its page opens), and the viewer's own leads to 내 프로필.
 */
export function MemberCard({
  member,
  own,
  opens,
}: {
  member: Member;
  /** The viewer's own card. */
  own: boolean;
  /** The viewer may see the profile. */
  opens: boolean;
}) {
  const router = useRouter();
  const { card, open, size, origin, openCard, close } = useCardPeek<HTMLElement>(
    `/members/${member.id}`,
  );
  return (
    <>
      <MemberFace
        ref={card}
        member={member}
        onOpen={own ? () => router.push("/profile") : opens ? openCard : undefined}
        // While open, the panel is this card: the original steps out of view.
        className={open ? "invisible" : undefined}
      />
      {open ? (
        <ProfileModal
          memberId={member.id}
          onClose={close}
          origin={origin}
          face={<MemberFace member={member} style={size ?? undefined} />}
        />
      ) : null}
    </>
  );
}

/** The card itself, laid out like a name card: picture on the left, name and tags beside it. */
function MemberFace({
  ref,
  member,
  onOpen,
  className,
  style,
}: {
  ref?: Ref<HTMLElement>;
  member: Member;
  onOpen?: () => void;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <article
      ref={ref}
      style={style}
      className={clsx(
        "relative flex items-center gap-3 card px-4 py-3.5 max-sm:gap-2.5 max-sm:p-3",
        member.position && positionCardClassName(member.position),
        onOpen && [openableCardClassName, cardHoverBorderClassName(member.position)],
        className,
      )}
    >
      <Avatar
        name={member.name}
        src={member.avatarPath ? storageFileUrl(member.avatarPath) : null}
        className="size-12 text-[1.0625rem] max-sm:size-10 max-sm:text-[0.9375rem]"
      />
      <div className="grid min-w-0 flex-1 gap-1.5">
        <h3 className="min-w-0 text-[1rem] leading-[1.4] max-sm:text-[0.9375rem]">
          <MemberNameLine member={member} stack>
            {onOpen ? (
              // The button's ::after covers the card, so the whole card opens the profile.
              <button
                type="button"
                onClick={onOpen}
                aria-label={`${member.name} 프로필 보기`}
                className="shrink-0 cursor-pointer font-[inherit] tracking-[inherit] after:absolute after:inset-0 after:rounded-card focus-visible:outline-none"
              >
                {member.name}
              </button>
            ) : null}
          </MemberNameLine>
        </h3>
        <MemberTags position={member.position} grade={member.grade} />
      </div>
    </article>
  );
}
