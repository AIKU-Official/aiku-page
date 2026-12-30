"use client";

import dynamic from "next/dynamic";

import { composeProjectMarkdown } from "@/lib/markdown/compose";
import type { Project } from "@/lib/projects/types";

// The markdown renderer (with its formulas) is large, so it comes apart from the
// page and only once there is a project to show.
const loadMarkdown = () => import("@/components/markdown/Markdown").then((it) => it.Markdown);
const Markdown = dynamic(loadMarkdown);

/** Fetches the renderer ahead, so a card opens with its write-up already there. */
export const preloadProjectBody = () => void loadMarkdown();

/** A project's write-up, in its panel or on its page. */
export function ProjectBody({ project }: { project: Project }) {
  return (
    <div className="peek-body mt-7 border-t border-soft-line max-sm:mt-5 [&_.markdown-body]:max-w-none">
      <Markdown>{composeProjectMarkdown(project)}</Markdown>
    </div>
  );
}
