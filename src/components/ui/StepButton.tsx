import { ChevronLeftIcon, ChevronRightIcon } from "@/components/ui/icons";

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
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full text-muted transition-colors hover:bg-ink/6 hover:text-ink disabled:pointer-events-none disabled:opacity-35"
    >
      <Icon className="size-4" />
    </button>
  );
}
