"use client";

import { useRouter } from "next/navigation";

import { getProject } from "@/actions/projects";
import { BackLink } from "@/components/navigation/BackLink";
import { usePageTitle } from "@/lib/navigation/use-page-title";
import type { Project } from "@/lib/projects/types";
import { siteName } from "@/lib/site";

import { EditProject } from "./EditProject";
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
      {({ project, seasons }, _, reload) => (
        <ProjectPage project={project} seasons={seasons} reload={reload} />
      )}
    </ProjectGate>
  );
}

function ProjectPage({
  project,
  seasons,
  reload,
}: {
  project: Project;
  seasons: string[];
  reload: () => Promise<void>;
}) {
  const router = useRouter();
  usePageTitle(`${project.title} | ${siteName}`);

  return (
    <>
      <BackLink fallback={{ href: `/projects#project-${project.id}`, label: "프로젝트 목록" }} />
      <article className="relative mt-5 max-sm:mt-4">
        <ProjectFace
          as="h1"
          project={project}
          action={
            <EditProject
              project={project}
              seasons={seasons}
              onSaved={async (removed) => {
                if (removed) router.replace("/projects");
                else await reload();
              }}
            />
          }
        />
        <ProjectBody project={project} />
      </article>
    </>
  );
}
