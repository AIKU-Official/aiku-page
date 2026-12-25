import { StepButton } from "@/components/ui/StepButton";

/** "< 2 / 5 >" for a list shown a page at a time; nothing when one page holds it all. */
export function PageSteps({
  page,
  pages,
  what,
  onPage,
  className,
}: {
  /** The page shown, from 0. */
  page: number;
  pages: number;
  /** What is turned through, for the arrows' names: "소식". */
  what: string;
  onPage: (page: number) => void;
  className?: string;
}) {
  if (pages <= 1) return null;
  return (
    <div className={className}>
      <div className="flex items-center justify-center gap-1">
        <StepButton
          to="previous"
          label={`이전 ${what}`}
          disabled={page === 0}
          onClick={() => onPage(page - 1)}
        />
        <span
          aria-live="polite"
          className="min-w-14 text-center text-small text-muted tabular-nums"
        >
          {page + 1} / {pages}
        </span>
        <StepButton
          to="next"
          label={`다음 ${what}`}
          disabled={page >= pages - 1}
          onClick={() => onPage(page + 1)}
        />
      </div>
    </div>
  );
}
