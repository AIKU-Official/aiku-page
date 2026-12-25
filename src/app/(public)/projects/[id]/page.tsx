import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Section } from "@/components/layout/Section";
import { ProjectStandalone } from "@/components/projects/ProjectStandalone";
import { idSchema } from "@/lib/validators";

// As on /projects. The project's name is left out: anyone can ask for the page.
export const metadata: Metadata = {
  title: "프로젝트",
  robots: { index: false, follow: false },
};

/** One project on its own page; its content loads for members only. */
export default async function ProjectPage({ params }: PageProps<"/projects/[id]">) {
  const { id } = await params;
  if (!idSchema.safeParse(id).success) notFound();

  return (
    <Section className="pt-8 max-lg:pt-8 max-sm:pt-5">
      <div className="site-container">
        <ProjectStandalone id={id} />
      </div>
    </Section>
  );
}
