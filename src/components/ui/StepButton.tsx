import { ChevronLeftIcon, ChevronRightIcon } from "@/components/ui/icons";

import { IconButton } from "./IconButton";

/** "<" or ">" that goes one step back or on (a period, a week, a page of news); the same size and states on both sides. */
export function StepButton({
  to,
  label,
  disabled,
  onClick,
}: {
  to: "previous" | "next";
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  const Icon = to === "previous" ? ChevronLeftIcon : ChevronRightIcon;
  return (
    <IconButton label={label} disabled={disabled} onClick={onClick}>
      <Icon className="size-4" />
    </IconButton>
  );
}
