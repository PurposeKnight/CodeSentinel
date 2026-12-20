"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, formatDate } from "@/lib/api";
import { agents, type Review, type Finding } from "@/lib/types";
import Icon from "./Icon";
import Status from "./Status";
import StartReview from "./StartReview";

function CodeFix({ value }: { value: unknown }) {
  if (typeof value === "string")
    return (
      <pre className="code-block">
        <code>{value}</code>
      </pre>
    );
  if (value && typeof value === "object")
    return (
      <pre className="code-block">
        <code>{JSON.stringify(value, null, 2)}</code>
      </pre>
    );
  return null;
}
function FindingCard({ finding, index }: { finding: Finding; index: number }) {
  return (
    <details className="finding-card panel" open={index === 0}>
      <summary className="finding-heading">
        <span
          className={`severity-badge severity-${finding.severity || "info"}`}
        >
          {finding.severity || "Suggestion"}
        </span>
        <div>
          <h3>
            {finding.description ||
              finding.explanation ||
              "Review recommendation"}
          </h3>
          <p className="mono">
            {finding.file || "General recommendation"}
            {finding.line ? `:${finding.line}` : ""}
            {finding.scanner ? ` · ${finding.scanner}` : ""}
            {finding.vulnerability_id ? ` · ${finding.vulnerability_id}` : ""}
          </p>
        </div>
        <Icon name="chevron" size={16} />
      </summary>
      <div className="finding-body">
        {finding.explanation && finding.description && (
          <>
            <h4>WHY IT MATTERS</h4>
            <p>{finding.explanation}</p>
          </>
        )}
        {finding.test_status && (
          <>
            <h4>TEST COVERAGE</h4>
            <p>{finding.test_status}</p>
          </>
        )}
        {finding.recommendation && (
          <>
            <h4>RECOMMENDED NEXT STEP</h4>
            <p>
              {typeof finding.recommendation === "string"
                ? finding.recommendation
                : JSON.stringify(finding.recommendation)}
            </p>
          </>
        )}
        {finding.recommendations && (
          <>
            <h4>RECOMMENDED TESTS</h4>
            <ul>
              {finding.recommendations.map((text, idx) => (
                <li key={idx}>
                  {typeof text === "string" ? text : JSON.stringify(text)}
                </li>
              ))}
            </ul>
          </>
        )}
        {finding.code_fix !== null && finding.code_fix !== undefined && (
          <>
            <h4>SUGGESTED FIX · REVIEW BEFORE APPLYING</h4>
            <CodeFix value={finding.code_fix} />
          </>
        )}
      </div>
    </details>
  );
}

export default function ReviewReport({
  initialReview,
}: {
  initialReview: Review;
}) {
  const [review, setReview] = useState(initialReview);
  const [active, setActive] = useState(
    initialReview.tasks?.[0]?.agent || "security-agent",
  );
  const [severity, setSeverity] = useState("all");
  const [error, setError] = useState("");
  const running = ["pending", "running"].includes(review.status);
  useEffect(() => {
    if (!running) return;
    let mounted = true;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const data = await api<Review>(`/reviews/${initialReview.id}`);
        if (mounted) {
          setReview(data);
          setError("");
        }
      } catch (err) {
        if (mounted) setError((err as Error).message);
      } finally {
        if (mounted)
          timer = setTimeout(
            refresh,
            initialReview.engine === "github-actions" ? 15000 : 2000,
          );
      }
    }
    timer = setTimeout(refresh, 1000);
    return () => {
      mounted = false;
      clearTimeout(timer);
    };
  }, [initialReview.id, initialReview.engine, running]);
  const task = review.tasks?.find((item) => item.agent === active);
  const findings = task?.report?.findings || [];
  const filtered = findings.filter(
    (finding) =>
      severity === "all" ||
      (finding.severity || "info").toLowerCase() === severity,
  );
  const failedTasks =
    review.tasks?.filter((item) => item.status === "failed") || [];
  const completeCount =
    review.tasks?.filter((item) =>
      ["failed", "completed"].includes(item.status),
    ).length || 0;
  const currentAgent = agents.find((agent) => agent.key === active);
  function download() {
    const blob = new Blob([JSON.stringify(review, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `codesentinel-${review.repository.replace("/", "-")}-pr-${review.pull_request_number}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }
  return (
    <main className="main-wrapper">
      <Link href="/reviews" className="back-link">
        <Icon name="arrow" size={14} />
        Back to all reviews
      </Link>
      <header className="page-header">
        <div>
          <div className="eyebrow">
            PULL REQUEST #{review.pull_request_number}
          </div>
          <div className="review-title">
            <h1>{review.repository}</h1>
            <Status value={review.status} />
          </div>
          <p>
            Started {formatDate(review.created_at)} · {completeCount} of{" "}
            {review.tasks?.length || 0} checks finished
          </p>
        </div>
        <div className="inline-actions">
          <button className="button button-secondary" onClick={download}>
            <Icon name="download" size={16} />
            Export report
          </button>
          <StartReview compact repository={review.repository} />
        </div>
      </header>
      {error && (
        <div className="notice notice-error" role="alert">
          {error} This report may be out of date.
        </div>
      )}
      {review.tasks?.some((item) => item.report?.demo) && (
        <div className="notice">
          <Icon name="book" size={18} />
          <span>
            This report includes sample AI findings. Demo reports illustrate the
            workflow; they are not evidence about the real pull request.
          </span>
        </div>
      )}
      {review.workflow_url && (
        <div className="notice">
          <span>
            Review jobs and reports live in GitHub Actions. Reports expire after
            their retention period.
          </span>
          <a
            className="text-link"
            href={review.workflow_url}
            target="_blank"
            rel="noreferrer"
          >
            Open workflow <Icon name="external" size={14} />
          </a>
        </div>
      )}
      <section
        className="metrics-grid report-metrics"
        aria-label="Review scores"
      >
        {[
          ["Overall quality", review.score],
          ["Security", review.security_score],
          ["Architecture", review.architecture_score],
          ["Performance", review.performance_score],
          ["Documentation", review.documentation_score],
        ].map(([name, score]) => (
          <article className="metric-card" key={name}>
            <div className="metric-label">{name}</div>
            <strong className="metric-value">
              {score ?? "—"}
              <span>{score !== null ? "/ 100" : "Not scored"}</span>
            </strong>
          </article>
        ))}
      </section>
      <div className="panel report-summary">
        <Icon
          name={
            running ? "clock" : review.status === "failed" ? "alert" : "shield"
          }
          size={22}
        />
        <div>
          <h2>
            {running
              ? "Your review is in progress"
              : review.status === "failed"
                ? "A few things need your attention"
                : "The review checks passed"}
          </h2>
          <p>
            {running
              ? "The agents are working through this pull request. This report updates automatically."
              : failedTasks.length
                ? failedTasks
                    .map((item) => item.reason || `${item.agent} failed`)
                    .join(" ")
                : "All enabled checks finished successfully. Review the suggestions below before making your release decision."}
          </p>
        </div>
      </div>
      <div className="report-layout">
        <aside className="panel agent-list" aria-label="Review agents">
          <h2>REVIEW BREAKDOWN</h2>
          {agents.map((agent) => {
            const item = review.tasks?.find(
              (candidate) => candidate.agent === agent.key,
            );
            return (
              <button
                key={agent.key}
                className={`agent-button ${active === agent.key ? "selected" : ""}`}
                onClick={() => {
                  setActive(agent.key);
                  setSeverity("all");
                }}
                aria-pressed={active === agent.key}
              >
                <span>{agent.name}</span>
                {item ? (
                  <Status value={item.status} />
                ) : (
                  <small>Not enabled</small>
                )}
              </button>
            );
          })}
        </aside>
        <section>
          <div className="findings-header">
            <div>
              <h2>
                {currentAgent?.name}{" "}
                {active === "deployment-agent" ? "decision" : "findings"}
              </h2>
              <p>{currentAgent?.description}</p>
              {typeof task?.report?.method === "string" && (
                <p>{task.report.method}</p>
              )}
            </div>
            {task && <Status value={task.status} />}
          </div>
          {!task ? (
            <div className="panel empty-state empty-agent">
              <Icon name="settings" size={24} />
              <h3>This agent wasn&apos;t enabled</h3>
              <p>
                Enable it in repository settings to include it in future
                reviews.
              </p>
              <Link href="/repositories" className="text-link">
                Repository settings
                <Icon name="arrow" size={14} />
              </Link>
            </div>
          ) : active === "deployment-agent" ? (
            <div className="panel guide-section">
              <h2>
                {task.status === "failed"
                  ? "Release check blocked"
                  : task.status === "completed"
                    ? "Release checks passed"
                    : "Waiting for analysis"}
              </h2>
              <p>
                {task.reason ||
                  task.report?.details ||
                  "The release gate runs after all analysis agents finish."}
              </p>
              <p className="release-note">
                This is a GitHub Actions release check, not a deployment. Make
                the workflow a required check in branch protection if it should
                block merging.
              </p>
            </div>
          ) : (
            <>
              {task.status === "failed" && (
                <div role="alert" className="notice notice-error">
                  {task.reason ||
                    "This agent could not finish. The review cannot pass with incomplete analysis."}
                </div>
              )}
              {findings.length > 0 && (
                <div
                  className="severity-filters"
                  aria-label="Filter by severity"
                >
                  {["all", "critical", "high", "medium", "low", "info"].map(
                    (value) => (
                      <button
                        key={value}
                        className={severity === value ? "selected" : ""}
                        aria-pressed={severity === value}
                        onClick={() => setSeverity(value)}
                      >
                        {value === "all"
                          ? `All findings (${findings.length})`
                          : value.charAt(0).toUpperCase() + value.slice(1)}
                      </button>
                    ),
                  )}
                </div>
              )}
              {filtered.map((finding, index) => (
                <FindingCard
                  key={`${active}-${index}-${severity}`}
                  finding={finding}
                  index={index}
                />
              ))}
              {!filtered.length && (
                <div className="panel empty-state empty-agent">
                  <Icon
                    name={task.status === "completed" ? "check" : "clock"}
                    size={25}
                  />
                  <h3>
                    {task.status === "completed"
                      ? findings.length
                        ? "No findings match this filter"
                        : "No findings reported"
                      : task.status === "failed"
                        ? "Analysis incomplete"
                        : "Analysis in progress"}
                  </h3>
                  <p>
                    {task.status === "completed"
                      ? "Review other agents for the complete picture."
                      : "This panel will update when the analysis finishes."}
                  </p>
                </div>
              )}
            </>
          )}
          <div className="report-meta">
            <Icon name="external" size={13} />
            <a
              href={`https://github.com/${review.repository}/pull/${review.pull_request_number}`}
              target="_blank"
              rel="noreferrer"
            >
              View pull request on GitHub
            </a>
          </div>
        </section>
      </div>
    </main>
  );
}
