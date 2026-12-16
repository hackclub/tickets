import axios, { isAxiosError } from "axios";
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  Clock,
  Code2,
  Search,
  ShieldAlert,
  Sparkles,
  XCircle,
} from "lucide-react";
import React, { useState } from "react";
import { Link, useSearchParams } from "react-router";
import type { Route } from "./+types/_landing.status";
import DecorativeDivider from "~/components/DecorativeDivider";
import SiteDecorations from "~/components/SiteDecorations";

export type ReviewStatus =
  | "under_review"
  | "fraud_review_1"
  | "fraud_review_2"
  | "approved"
  | "rejected";

export interface ProjectReviewStatus {
  id: string;
  projectName: string;
  movieName: string;
  codeUrl: string;
  playableUrl: string;
  description: string;
  screenshot: string;
  builderName: string;
  slackUrl: string;
  plannedMovieToWatch: string;
  hoursSpent: number | null;
  reviewRemark: string;
  submittedAt: string;
  updatedAt: string;
  review: {
    status: ReviewStatus;
    firstRoundComplete: boolean;
    sentToFraudSquad: boolean;
    notificationSent: boolean;
    fulfilled: boolean;
    approved: boolean;
  };
}

interface ReviewStage {
  number: string;
  title: string;
  badge: string;
  state: "done" | "active" | "failed" | "pending";
}

function getStatusErrorMessage(err: unknown): string {
  if (isAxiosError(err)) {
    if (!err.response) {
      return "Could not reach the server right now. Check your connection and try again.";
    }
    const message = err.response.data?.message;
    if (Array.isArray(message) && message.length > 0) return message.join(". ");
    if (typeof message === "string" && message) return message;
    if (err.response.status === 404) {
      return "No submitted project was found for that GitHub link.";
    }
  }
  return "Something went wrong while checking that link.";
}

function formatDate(iso: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function buildReviewStages(project: ProjectReviewStatus): ReviewStage[] {
  const { status, sentToFraudSquad, fulfilled, approved } = project.review;

  if (status === "rejected") {
    const rejectedStages: ReviewStage[] = [
      {
        number: "01",
        title: "Under review",
        badge: "Failed",
        state: "failed",
      },
      {
        number: "02",
        title: "Fraud review 1",
        badge: "Failed",
        state: "failed",
      },
    ];

    if (sentToFraudSquad) {
      rejectedStages.push({
        number: "03",
        title: "Fraud review 2 (Fraud squad)",
        badge: "Failed",
        state: "failed",
      });
    }

    rejectedStages.push({
      number: sentToFraudSquad ? "04" : "03",
      title: "Rejected",
      badge: "Failed",
      state: "failed",
    });

    return rejectedStages;
  }

  const stages: ReviewStage[] = [
    {
      number: "01",
      title: "Under review",
      badge: status === "under_review" ? "In progress" : "Done",
      state: status === "under_review" ? "active" : "done",
    },
    {
      number: "02",
      title: "Fraud review 1",
      badge:
        status === "under_review"
          ? "Waiting"
          : status === "fraud_review_1"
            ? "In progress"
            : sentToFraudSquad
              ? "Failed"
              : "Approved",
      state:
        status === "under_review"
          ? "pending"
          : status === "fraud_review_1"
            ? "active"
            : sentToFraudSquad
              ? "failed"
              : "done",
    },
  ];

  if (sentToFraudSquad) {
    stages.push({
      number: "03",
      title: "Fraud review 2 (Fraud squad)",
      badge: status === "fraud_review_2" ? "In progress" : "Approved",
      state: status === "fraud_review_2" ? "active" : "done",
    });
  }

  stages.push({
    number: sentToFraudSquad ? "04" : "03",
    title: approved ? "Approved" : "Decision",
    badge: approved ? (fulfilled ? "Fulfilled" : "Approved") : "Pending",
    state: approved ? "done" : "pending",
  });

  return stages;
}

function getHeadlineStatusLabel(project: ProjectReviewStatus): string {
  const { status, fulfilled } = project.review;
  switch (status) {
    case "under_review":
      return "Under review";
    case "fraud_review_1":
      return "In Fraud review 1";
    case "fraud_review_2":
      return "In Fraud review 2 (Fraud squad)";
    case "approved":
      return fulfilled ? "Approved and fulfilled" : "Approved";
    case "rejected":
      return "Rejected";
  }
}

export function meta({}: Route.MetaArgs) {
  return [
    { title: "Track review status - Tickets - Hack club" },
    {
      name: "description",
      content:
        "Check where your Tickets movie project is in the review queue using your GitHub repository link.",
    },
  ];
}

function sanitizeRepoInput(raw: string): string {
  const trimmed = raw.trim().split(/[?#]/)[0];
  const withScheme = /^(www\.)?github\.com\//i.test(trimmed)
    ? `https://${trimmed}`
    : trimmed;
  return withScheme
    .replace(/^http:\/\//i, "https://")
    .replace(/^https:\/\/www\.github\.com/i, "https://github.com")
    .replace(/\/+$/, "")
    .replace(/\.git$/i, "")
    .replace(/\/+$/, "");
}

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  const url = new URL(request.url);
  const rawCodeUrl = url.searchParams.get("codeUrl")?.trim() ?? "";

  if (!rawCodeUrl) {
    return {
      initialCodeUrl: "",
      projects: [] as ProjectReviewStatus[],
      error: null,
    };
  }

  const codeUrl = sanitizeRepoInput(rawCodeUrl);

  try {
    const res = await axios.get<ProjectReviewStatus[]>("/api/submit/status", {
      params: { codeUrl },
    });
    return {
      initialCodeUrl: codeUrl,
      projects: Array.isArray(res.data) ? res.data : [],
      error: null,
    };
  } catch (err) {
    return {
      initialCodeUrl: codeUrl,
      projects: [] as ProjectReviewStatus[],
      error: getStatusErrorMessage(err),
    };
  }
}

export default function StatusPage({ loaderData }: Route.ComponentProps) {
  const [, setSearchParams] = useSearchParams();
  const [codeUrlInput, setCodeUrlInput] = useState(
    loaderData?.initialCodeUrl ?? "",
  );
  const [projects, setProjects] = useState<ProjectReviewStatus[]>(
    loaderData?.projects ?? [],
  );
  const [error, setError] = useState<string | null>(loaderData?.error ?? null);
  const [loading, setLoading] = useState(false);

  const handleLookup = async (e: React.SubmitEvent) => {
    e.preventDefault();
    const sanitized = sanitizeRepoInput(codeUrlInput);
    if (!sanitized || loading) return;

    setCodeUrlInput(sanitized);
    setLoading(true);
    setError(null);
    setSearchParams({ codeUrl: sanitized }, { replace: true });

    try {
      const res = await axios.get<ProjectReviewStatus[]>("/api/submit/status", {
        params: { codeUrl: sanitized },
      });
      setProjects(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      setProjects([]);
      setError(getStatusErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="container status-page">
      <section className="projects-hero">
        <h1 className="sub-title">
          <span className="text-shadow-border-black">
            Track your project review
          </span>
        </h1>
      </section>

      <div className="site-decoration-field submit-decoration-field">
        <SiteDecorations />

        <div className="site-decoration-content submit-decoration-content">
          <section className="status-lookup-ticket" aria-label="Lookup form">
            <form onSubmit={handleLookup} className="status-lookup-form">
              <label htmlFor="statusCodeUrl" className="form-label">
                <span>GitHub repository URL you submitted</span>
              </label>

              <div className="status-lookup-row">
                <input
                  id="statusCodeUrl"
                  type="text"
                  inputMode="url"
                  className="ht-input"
                  placeholder="https://github.com/username/repository"
                  value={codeUrlInput}
                  onChange={(e) => setCodeUrlInput(e.target.value)}
                  required
                />
                <button
                  type="submit"
                  className="btn-rsvp status-lookup-btn"
                  disabled={loading}
                >
                  <Search size={17} aria-hidden="true" />
                  <span>{loading ? "Checking..." : "Check status"}</span>
                </button>
              </div>
            </form>

            {error && (
              <div className="error-banner status-error-banner" role="alert">
                {error}
              </div>
            )}
          </section>

          {projects.map((project, index) => {
            const stages = buildReviewStages(project);
            const submissionNumber = projects.length - index;

            return (
              <div key={project.id} className="status-entry-group">
                {index > 0 && (
                  <div className="film-perforation" aria-hidden="true">
                    <span className="perforation-line"></span>
                    <div className="sprocket-cluster">
                      <span className="sprocket-hole"></span>
                      <span className="sprocket-hole"></span>
                      <span className="sprocket-hole"></span>
                      <span className="sprocket-hole"></span>
                    </div>
                    <span className="perforation-line"></span>
                  </div>
                )}

                <div className="status-result-stack">
                  <section
                    className="status-pipeline-ticket"
                    aria-label="Review stages"
                  >
                    <div className="status-pipeline-header">
                      <div className="status-pipeline-title-wrap">
                        <span className="status-headline-pill">
                          {project.review.status === "approved" && (
                            <Sparkles size={15} aria-hidden="true" />
                          )}
                          {project.review.status === "rejected" && (
                            <XCircle size={15} aria-hidden="true" />
                          )}
                          {project.review.status === "fraud_review_2" && (
                            <ShieldAlert size={15} aria-hidden="true" />
                          )}
                          {(project.review.status === "under_review" ||
                            project.review.status === "fraud_review_1") && (
                            <Clock size={15} aria-hidden="true" />
                          )}
                          <span>{getHeadlineStatusLabel(project)}</span>
                        </span>
                      </div>

                      {projects.length > 1 && (
                        <span className="status-submission-badge">
                          {index === 0
                            ? `Submission #${submissionNumber} · Latest`
                            : `Submission #${submissionNumber}`}
                        </span>
                      )}
                    </div>

                    <div
                      className={`status-reel-grid ${stages.length === 4 ? "status-reel-grid--four" : ""}`}
                    >
                      {stages.map((stage) => (
                        <div
                          key={stage.number}
                          className={`status-reel-frame status-reel-frame--${stage.state}`}
                        >
                          <div className="status-reel-top">
                            <span className="frame-number">{stage.number}</span>
                            <span
                              className={`status-stage-pill status-stage-pill--${stage.state}`}
                            >
                              {stage.state === "done" && (
                                <Check size={12} aria-hidden="true" />
                              )}
                              {stage.state === "failed" && (
                                <AlertCircle size={12} aria-hidden="true" />
                              )}
                              <span>{stage.badge}</span>
                            </span>
                          </div>
                          <div className="frame-title">{stage.title}</div>
                        </div>
                      ))}
                    </div>
                  </section>

                  <article className="status-detail-ticket">
                    {project.screenshot && (
                      <>
                        <div className="status-detail-media">
                          {project.playableUrl ? (
                            <a
                              href={project.playableUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="project-screen-link"
                              aria-label={`Open ${project.projectName} live project`}
                            >
                              <img
                                src={project.screenshot}
                                alt={`Screenshot of ${project.projectName}`}
                                className="project-screen-img"
                              />
                            </a>
                          ) : (
                            <div className="project-screen-link">
                              <img
                                src={project.screenshot}
                                alt={`Screenshot of ${project.projectName}`}
                                className="project-screen-img"
                              />
                            </div>
                          )}
                        </div>

                        <div
                          className="project-ticket-tear"
                          aria-hidden="true"
                        ></div>
                      </>
                    )}

                    <div className="status-detail-body">
                      <div>
                        {project.movieName && (
                          <p className="project-movie-line">
                            Inspired by {project.movieName}
                          </p>
                        )}
                        <h2 className="status-project-title">
                          {project.projectName || "Untitled project"}
                        </h2>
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
                            <span className="project-builder-name">
                              {project.builderName}
                            </span>
                          )}
                        </p>
                      </div>

                      {project.description && (
                        <p className="status-project-description">
                          {project.description}
                        </p>
                      )}

                      <div className="status-meta-grid">
                        {project.hoursSpent !== null && (
                          <div className="status-meta-card">
                            <span className="status-meta-label">
                              Hours reviewed
                            </span>
                            <span className="status-meta-value">
                              {project.hoursSpent}h
                            </span>
                          </div>
                        )}

                        {project.plannedMovieToWatch && (
                          <div className="status-meta-card">
                            <span className="status-meta-label">
                              Next movie to watch
                            </span>
                            <span className="status-meta-value">
                              {project.plannedMovieToWatch}
                            </span>
                          </div>
                        )}

                        {formatDate(project.submittedAt) && (
                          <div className="status-meta-card">
                            <span className="status-meta-label">
                              Submitted on
                            </span>
                            <span className="status-meta-value">
                              {formatDate(project.submittedAt)}
                            </span>
                          </div>
                        )}
                      </div>

                      {project.review.status === "rejected" ? (
                        <div className="status-remark-box">
                          <span className="status-meta-label">
                            Why it wasn&apos;t approved
                          </span>
                          <p className="status-remark-text">
                            For privacy, the rejection reason isn&apos;t shown
                            here. It was or will be sent to your DM on Slack.
                          </p>
                        </div>
                      ) : (
                        project.reviewRemark && (
                          <div className="status-remark-box">
                            <span className="status-meta-label">
                              Reviewer note
                            </span>
                            <p className="status-remark-text">
                              {project.reviewRemark}
                            </p>
                          </div>
                        )
                      )}

                      <div className="project-ticket-actions">
                        {project.playableUrl && (
                          <a
                            href={project.playableUrl}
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
                    </div>
                  </article>
                </div>
              </div>
            );
          })}

          <DecorativeDivider />

          <div className="cta-banner projects-cta-banner">
            <h2 className="cta-title">Got another movie idea ready?</h2>
            <Link to="/submit" className="btn-rsvp">
              <span>Submit your project</span>
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
