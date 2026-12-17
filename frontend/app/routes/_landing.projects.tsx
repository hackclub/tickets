import axios from "axios";
import { ArrowUpRight, Code2, RefreshCcw } from "lucide-react";
import { useRevalidator } from "react-router";
import type { Route } from "./+types/_landing.projects";
import SiteDecorations from "~/components/SiteDecorations";

export interface ShowcaseProject {
  id: string;
  name: string;
  movie: string;
  screenshot: string;
  builderName: string;
  slackUrl: string;
  codeUrl: string;
  liveUrl: string;
}

export function meta({}: Route.MetaArgs) {
  return [
    { title: "Best projects - Tickets - Hack club" },
    {
      name: "description",
      content:
        "Check out some of the best projects built around movies and shipped to Tickets.",
    },
  ];
}

export async function clientLoader() {
  try {
    const res = await axios.get<ShowcaseProject[]>("/api/submit/best");
    if (res.status === 200 && Array.isArray(res.data)) {
      return { projects: res.data, error: null };
    }
    return {
      projects: [] as ShowcaseProject[],
      error: "Could not load the projects right now.",
    };
  } catch {
    return {
      projects: [] as ShowcaseProject[],
      error: "Could not load the projects right now.",
    };
  }
}

function ProjectScreen({ project }: { project: ShowcaseProject }) {
  const content = project.screenshot ? (
    <img
      src={project.screenshot}
      alt={`Screenshot of ${project.name}`}
      className="project-screen-img"
    />
  ) : (
    <div className="project-screen-empty">No preview image</div>
  );

  if (!project.liveUrl) {
    return <div className="project-screen-link">{content}</div>;
  }

  return (
    <a
      href={project.liveUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="project-screen-link"
      aria-label={`Open ${project.name} live project`}
    >
      {content}
    </a>
  );
}

function ProjectMetaAndActions({ project }: { project: ShowcaseProject }) {
  return (
    <>
      <div>
        {project.movie && (
          <p className="project-movie-line">Inspired by {project.movie}</p>
        )}
        <h2 className="project-card-title">{project.name}</h2>
        <p className="project-builder-row">
          <span>Built by</span>
          {project.slackUrl ? (
            <a
              href={project.slackUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="slack-link project-slack-link"
            >
              <span>{project.builderName}</span>
              <ArrowUpRight size={15} aria-hidden="true" />
            </a>
          ) : (
            <span className="project-builder-name">{project.builderName}</span>
          )}
        </p>
      </div>

      {(project.liveUrl || project.codeUrl) && (
        <div className="project-ticket-actions">
          {project.liveUrl && (
            <a
              href={project.liveUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-rsvp"
            >
              <span>See it live</span>
              <ArrowUpRight size={17} aria-hidden="true" />
            </a>
          )}
          {project.codeUrl && (
            <a
              href={project.codeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary"
            >
              <Code2 size={16} aria-hidden="true" />
              <span>View code</span>
            </a>
          )}
        </div>
      )}
    </>
  );
}

export default function ProjectsPage({ loaderData }: Route.ComponentProps) {
  const revalidator = useRevalidator();
  const projects = loaderData?.projects ?? [];
  const error = loaderData?.error ?? null;

  return (
    <main className="container projects-page">
      <section className="projects-hero">
        <h1 className="sub-title">
          <span className="text-shadow-border-black">
            Best projects shipped to Tickets
          </span>
        </h1>
      </section>

      <div className="site-decoration-field submit-decoration-field">
        <SiteDecorations />

        <div className="site-decoration-content submit-decoration-content">
          {error ? (
            <div className="projects-status-ticket" role="alert">
              <p className="projects-status-text">{error}</p>
              <button
                type="button"
                className="btn-rsvp"
                onClick={() => revalidator.revalidate()}
                disabled={revalidator.state === "loading"}
              >
                <RefreshCcw
                  size={16}
                  className={
                    revalidator.state === "loading" ? "animate-spin" : ""
                  }
                  aria-hidden="true"
                />
                <span>Try again</span>
              </button>
            </div>
          ) : projects.length === 0 ? (
            <div className="projects-status-ticket">
              <h2 className="project-card-title">
                No projects on the marquee yet
              </h2>
            </div>
          ) : (
            <section aria-label="Best projects">
              <div className="projects-ticket-grid">
                {projects.map((project, index) => {
                  const isRightColumn = index % 2 === 1;
                  const tiltClass = isRightColumn
                    ? "project-ticket-card--tilt-right project-ticket-card--staggered"
                    : "project-ticket-card--tilt-left";

                  return (
                    <article
                      key={project.id}
                      className={`project-ticket-card ${tiltClass}`}
                    >
                      <div className="project-ticket-visual">
                        <ProjectScreen project={project} />
                      </div>

                      <div
                        className="project-ticket-tear"
                        aria-hidden="true"
                      ></div>

                      <div className="project-ticket-body">
                        <ProjectMetaAndActions project={project} />
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

        </div>
      </div>
    </main>
  );
}
