import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { BackLink } from "@/components/navigation/BackLink";
import { Section } from "@/components/layout/Section";
import { Markdown } from "@/components/markdown/Markdown";
import { ProjectFace } from "@/components/projects/ProjectEntry";
import { ProjectResources } from "@/components/projects/ProjectResources";
import { getProject } from "@/lib/data/public";
import { composeProjectMarkdown } from "@/lib/markdown/compose";

// Refreshed on demand after admin edits; hourly as a safety net.
export const revalidate = 3600;

export async function generateMetadata({ params }: PageProps<"/projects/[id]">): Promise<Metadata> {
  const id = (await params).id;
  const project = await getProject(id);
  return project
    ? {
        title: project.title,
        description: project.oneLine || "AIKU 프로젝트입니다.",
        alternates: { canonical: `/projects/${id}` },
      }
    : { title: "프로젝트" };
}

/** A project on its own page: where phones open a card, and the panel's expand control leads. */
export default async function ProjectPage({ params }: PageProps<"/projects/[id]">) {
  const project = await getProject((await params).id);
  if (!project) notFound();

  return (
    <Section className="pt-8 max-lg:pt-8 max-sm:pt-5">
      <div className="site-container">
        <BackLink fallback={{ href: `/projects#project-${project.id}`, label: "프로젝트 목록" }} />
        <article className="relative mt-5 max-sm:mt-4">
          <ProjectFace
            period={project.period}
            title={project.title}
            tags={project.tags}
            oneLine={project.oneLine}
            awardRank={project.awardRank}
            people={project.people}
            resources={<ProjectResources project={project} />}
          />
          <div className="peek-body mt-7 border-t border-soft-line max-sm:mt-5 [&_.markdown-body]:max-w-none">
            <Markdown>{composeProjectMarkdown(project)}</Markdown>
          </div>
        </article>
      </div>
    </Section>
  );
}
