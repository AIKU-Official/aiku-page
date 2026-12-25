"use client";

import { useEffect } from "react";

import { getProject } from "@/actions/projects";
import { BackLink } from "@/components/navigation/BackLink";
import { nameCurrentStep } from "@/lib/navigation/trail";
import { siteName } from "@/lib/site";
import type { Project } from "@/lib/types";

import { ProjectBody } from "./ProjectBody";
import { ProjectFace } from "./ProjectEntry";
import { ProjectGate } from "./ProjectGate";

/**
 * A project on its own page: where phones open a card, and the panel's expand
 * control leads. Loads in the browser with the member's session.
 */
export function ProjectStandalone({ id }: { id: string }) {
  return (
    <ProjectGate load={(token) => getProject(token, id)} keepAs={`project ${id}`}>
      {(project) => <ProjectPage project={project} />}
    </ProjectGate>
  );
}

function ProjectPage({ project }: { project: Project }) {
  // The page is sent without the project's name; the tab and the next page's
  // back link take it once the member has it.
  useEffect(() => {
    document.title = `${project.title} | ${siteName}`;
    nameCurrentStep(window.location.pathname);
  }, [project.title]);

  return (
    <>
      <BackLink fallback={{ href: `/projects#project-${project.id}`, label: "프로젝트 목록" }} />
      <article className="relative mt-5 max-sm:mt-4">
        <ProjectFace project={project} />
        <ProjectBody project={project} />
      </article>
    </>
  );
}
