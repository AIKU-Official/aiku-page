import clsx from "clsx";

import { formatPoints } from "@/lib/activity/calendar";

/** Points in their one look: "-2.5점", red under zero, green over it and grey at zero. `unit` adds 점. */
export function PointsValue({
  points,
  unit = false,
  className,
}: {
  points: number;
  unit?: boolean;
  className?: string;
}) {
  return (
    <span
      className={clsx(
        "font-semibold tabular-nums",
        points === 0 ? "text-muted" : points < 0 ? "text-danger" : "text-green-800",
        className,
      )}
    >
      {formatPoints(points)}
      {unit ? "점" : ""}
    </span>
  );
}
