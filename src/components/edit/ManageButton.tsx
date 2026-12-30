import { IconButton } from "@/components/ui/IconButton";
import { PencilIcon, PlusIcon } from "@/components/ui/icons";

/**
 * The one sign of an editor on the site: a quiet round "+" beside the name of a
 * list, or a pencil on the thing it edits. Shown only to those who may write
 * (useCan); everything else, deleting included, is in the panel it opens.
 */
export function ManageButton({
  kind,
  label,
  onClick,
}: {
  kind: "add" | "edit";
  /** What it does, for a screen reader and on hover: "회차 추가", "발표 수정". */
  label: string;
  onClick: () => void;
}) {
  const Icon = kind === "add" ? PlusIcon : PencilIcon;
  return (
    <IconButton label={label} title={label} onClick={onClick}>
      <Icon className={kind === "add" ? "size-[1.125rem]" : "size-4"} />
    </IconButton>
  );
}
