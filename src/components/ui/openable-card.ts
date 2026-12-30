/**
 * A card that opens (a member, a project, a session), under the cursor and in focus: one lift,
 * one shadow and one ring for all of them. The border's colour on hover is the card's own.
 */
export const openableCardClassName =
  "transition-[translate,box-shadow,background-color,border-color] duration-200 hover:-translate-y-1 hover:shadow-(--shadow-lifted) has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-green-500";
