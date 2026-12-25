import clsx from "clsx";
import type { ComponentType, SVGProps } from "react";

import { resourceIconClassName } from "@/components/projects/ProjectResources";
import { ArxivIcon, GitHubIcon, GlobeIcon, HuggingFaceIcon } from "@/components/ui/icons";
import type { PaperLink, PaperLinkUrls } from "@/lib/types";

/** Where else a paper is found, in the order shown. */
const PAPER_LINKS: {
  key: PaperLink;
  label: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
}[] = [
  { key: "arxiv", label: "arXiv", Icon: ArxivIcon },
  { key: "huggingface", label: "Hugging Face", Icon: HuggingFaceIcon },
  { key: "github", label: "GitHub", Icon: GitHubIcon },
  { key: "project", label: "프로젝트 페이지", Icon: GlobeIcon },
];

/** A paper's links as round icons, those it has only; nothing when it has none. */
export function PaperLinks({
  title,
  links,
  className,
}: {
  title: string;
  links: PaperLinkUrls;
  className?: string;
}) {
  const shown = PAPER_LINKS.filter(({ key }) => links[key]);
  if (!shown.length) return null;
  return (
    <span
      role="group"
      aria-label={`${title} 링크`}
      className={clsx("flex flex-wrap gap-1.5", className)}
    >
      {shown.map(({ key, label, Icon }) => (
        <a
          key={key}
          href={links[key] ?? undefined}
          target="_blank"
          rel="noreferrer"
          title={label}
          aria-label={label}
          className={resourceIconClassName}
        >
          {/* The face is finer than the others and needs the room. */}
          <Icon className={key === "huggingface" ? "size-5" : "size-4"} />
        </a>
      ))}
    </span>
  );
}
