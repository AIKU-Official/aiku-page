import type { ComponentProps } from "react";

import { CenterPeek } from "@/components/ui/CenterPeek";

import { PointsPanel } from "./PointsPanel";

/** A member's points over the page, out of what was pressed: on 활동 점수 of 운영자 and on their profile. */
export function PointsPeek({
  origin,
  originRadius,
  onClose,
  ...panel
}: ComponentProps<typeof PointsPanel> &
  Pick<ComponentProps<typeof CenterPeek>, "origin" | "originRadius" | "onClose">) {
  return (
    <CenterPeek
      label={`${panel.name} 활동 점수`}
      origin={origin}
      originRadius={originRadius}
      onClose={onClose}
      blend="fade"
      expandable={false}
      width="max-w-[44rem]"
      className="p-10 max-lg:p-8 max-sm:p-5 max-sm:pt-14"
    >
      <PointsPanel {...panel} />
    </CenterPeek>
  );
}
