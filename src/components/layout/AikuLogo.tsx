import Image from "next/image";
import type { ComponentProps } from "react";

/**
 * AIKU's logo, as the header and the footer show it: `className` or `style` says how large.
 * It is given the file's own proportions, which keep it as it was drawn, and `sizes`, by
 * which the browser loads a copy no larger than it is shown.
 */
export function AikuLogo(
  props: Pick<ComponentProps<typeof Image>, "className" | "style" | "preload">,
) {
  return (
    <Image
      src="/assets/aiku-logo-green.png"
      alt="AIKU"
      width={640}
      height={197}
      sizes="84px"
      {...props}
    />
  );
}
