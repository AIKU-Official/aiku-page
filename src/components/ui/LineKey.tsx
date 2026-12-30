import clsx from "clsx";

/** The lines' colours in their fixed order, told apart in either theme and by colour-blind readers (globals.css). */
export const LINE_TONES = [
  "text-series-1",
  "text-series-2",
  "text-series-3",
  "text-series-4",
  "text-series-5",
  "text-series-6",
  "text-series-7",
  "text-series-8",
];

/** A short stroke of a chart's colour beside the name it stands for. */
export const LineKey = ({ tone }: { tone: string }) => (
  <span
    aria-hidden="true"
    className={clsx("h-[3px] w-3.5 shrink-0 rounded-full bg-current", tone)}
  />
);
