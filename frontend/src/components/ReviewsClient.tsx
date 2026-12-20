"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Review } from "@/lib/types";
import { api, formatDate } from "@/lib/api";
import Icon from "./Icon";
import Status from "./Status";
import StartReview from "./StartReview";

export default function ReviewsClient({
  initialReviews,
  overview = false,
  username = "developer",
  queued = false,
}: {
  initialReviews: Review[];
  overview?: boolean;
  username?: string;
  queued?: boolean;
}) {
  const [reviews, setReviews] = useState(initialReviews);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const data = await api<Review[]>("/reviews");
        if (active) {
          setReviews(data);
          setError("");
        }
      } catch (err) {
        if (active) setError((err as Error).message);
      } finally {
        if (active) timer = setTimeout(refresh, 15000);
      }
    }
    timer = setTimeout(refresh, 15000);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);
  async function refreshNow() {
    setRefreshing(true);
    try {
      setReviews(await api<Review[]>("/reviews"));
      setError("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRefreshing(false);
    }
  }
  const completed = reviews.filter((review) => review.status === "completed");
  const scored = reviews.filter((review) => review.score !== null);
  const average = scored.length
    ? Math.round(
        scored.reduce((sum, review) => sum + review.score!, 0) / scored.length,
      )
    : null;
  const running = reviews.filter((review) =>
    ["pending", "running"].includes(review.status),
  ).length;
  const failed = reviews.filter((review) => review.status === "failed").length;
  const filtered = reviews.filter(
    (review) =>
      (filter === "all" ||
        review.status === filter ||
        (filter === "active" &&
          ["pending", "running"].includes(review.status))) &&
      `${review.repository} ${review.pull_request_number}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const recent = overview ? filtered.slice(0, 5) : filtered;
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() - 6 + index);
    const key = date.toISOString().slice(0, 10);
    return {
      label: date.toLocaleDateString("en-US", {
        weekday: "short",
        timeZone: "UTC",
      }),
      count: reviews.filter((review) => review.created_at?.slice(0, 10) === key)
        .length,
    };
  });
  const max = Math.max(1, ...days.map((day) => day.count));
  return (
    <main className="main-wrapper">
      {queued && (
        <div className="notice notice-success" role="status">
          Your review is queued on GitHub Actions. It may take a minute to
          appear here. This page refreshes automatically.
        </div>
      )}
      <header className="page-header">
        <div>
          <div className="eyebrow">
            {overview
              ? "YOUR CODE, AT A GLANCE"
              : "EVERY PULL REQUEST. ONE PLACE."}
          </div>
          <h1>
            {overview ? `Welcome back, ${username}.` : "Pull request reviews"}
          </h1>
          <p>
            {overview
              ? "A little clarity before your next release. Here’s where things stand."
              : "Follow your reviews, investigate findings, and see what’s ready to ship."}
          </p>
        </div>
        <StartReview />
      </header>
      {overview && (
        <>
          <section className="metrics-grid" aria-label="Review statistics">
            {[
              {
                title: "Total reviews",
                value: reviews.length,
                icon: "review",
                detail: "Across your repositories",
                color: "neutral",
              },
              {
                title: "Average quality",
                value: average === null ? "—" : `${average}`,
                icon: "activity",
                detail: "Out of 100 · all scored reviews",
                color: "mint",
              },
              {
                title: "Reviews passed",
                value: completed.length,
                icon: "shield",
                detail: "Completed without a failed agent",
                color: "mint",
              },
              {
                title: "Need attention",
                value: failed,
                icon: "alert",
                detail: `${running} review${running === 1 ? "" : "s"} currently in progress`,
                color: "amber",
              },
            ].map((metric) => (
              <article key={metric.title} className="metric-card">
                <div className="metric-label">
                  {metric.title}
                  <span className={`metric-icon ${metric.color}`}>
                    <Icon name={metric.icon} size={17} />
                  </span>
                </div>
                <strong className="metric-value">
                  {metric.value}
                  {metric.title === "Average quality" && average !== null && (
                    <span>/ 100</span>
                  )}
                </strong>
                <p>{metric.detail}</p>
              </article>
            ))}
          </section>
          <section className="overview-middle">
            <article className="panel activity-panel">
              <div className="section-heading">
                <div>
                  <h2>Review activity</h2>
                  <p>A steady pulse on your codebase.</p>
                </div>
                <span className="subtle-tag">Last 7 days · UTC</span>
              </div>
              <div
                className="activity-chart"
                role="img"
                aria-label={days
                  .map((day) => `${day.label}: ${day.count} reviews`)
                  .join(", ")}
              >
                <div className="chart-scale">
                  <span>{max}</span>
                  <span>{Math.round(max / 2)}</span>
                  <span>0</span>
                </div>
                <div className="chart-columns">
                  {days.map((day, index) => (
                    <div className="chart-column" key={index}>
                      <div className="bar-track">
                        <div
                          title={`${day.count} reviews`}
                          className={`chart-bar ${index === 6 ? "today" : ""}`}
                          style={{
                            height: `${(day.count / max) * 100}%`,
                            minHeight: day.count ? 6 : 2,
                          }}
                        >
                          <span>{day.count}</span>
                        </div>
                      </div>
                      <span>{day.label}</span>
                    </div>
                  ))}
                </div>
              </div>
            </article>
            <article className="next-step-card">
              <span className="feature-icon">
                <Icon name="branch" size={24} />
              </span>
              <span className="eyebrow">BUILD A BETTER REVIEW HABIT</span>
              <h2>
                Connect once.
                <br />
                Review every pull request.
              </h2>
              <p>
                Connect a repository to run reviews automatically when a pull
                request opens or changes.
              </p>
              <Link href="/repositories" className="button button-dark">
                Manage repositories
                <Icon name="arrow" size={16} />
              </Link>
              <Link href="/guide" className="text-link">
                New here? See how it works
              </Link>
            </article>
          </section>
        </>
      )}
      <section className="panel review-panel">
        <div className="section-heading">
          <div className="heading-inline">
            <h2>{overview ? "Recent reviews" : "Review history"}</h2>
            <span className="count-badge">{reviews.length}</span>
          </div>
          <div className="inline-actions">
            <span className="live-label">
              <span />
              Refreshes every 15s
            </span>
            <button
              className="icon-button"
              onClick={refreshNow}
              disabled={refreshing}
              aria-label="Refresh reviews"
            >
              <Icon name="refresh" size={17} />
            </button>
            {overview && (
              <Link href="/reviews" className="text-link">
                View all
                <Icon name="arrow" size={15} />
              </Link>
            )}
          </div>
        </div>
        <div className="table-toolbar">
          <div className="filter-tabs" aria-label="Filter reviews">
            {[
              ["all", "All reviews"],
              ["completed", "Passed"],
              ["failed", "Needs attention"],
              ["active", "In progress"],
            ].map(([value, label]) => (
              <button
                key={value}
                className={filter === value ? "selected" : ""}
                onClick={() => setFilter(value)}
                aria-pressed={filter === value}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="search-input">
            <Icon name="search" size={16} />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label="Search reviews"
              placeholder="Search repository or PR…"
            />
          </label>
        </div>
        {error && (
          <div role="alert" className="notice notice-error table-notice">
            {error} Showing the last available data.
          </div>
        )}
        {recent.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Repository / pull request</th>
                  <th>Status</th>
                  <th>Quality score</th>
                  <th>Started</th>
                  <th>
                    <span className="sr-only">Open review</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {recent.map((review) => (
                  <tr key={review.id}>
                    <td>
                      <Link
                        className="repo-cell"
                        href={`/reviews/${review.id}`}
                      >
                        <span className="repo-icon">
                          <Icon name="repo" size={18} />
                        </span>
                        <span>
                          <strong>{review.repository}</strong>
                          <small>
                            <Icon name="branch" size={12} />
                            Pull request #{review.pull_request_number}
                          </small>
                        </span>
                      </Link>
                    </td>
                    <td>
                      <Status value={review.status} />
                    </td>
                    <td>
                      <div className="table-score">
                        <strong>
                          {review.score ?? "—"}
                          <small>
                            {review.score !== null ? "/100" : "Not scored yet"}
                          </small>
                        </strong>
                        {review.score !== null && (
                          <div className="score-track">
                            <span
                              className={review.score < 70 ? "warning" : ""}
                              style={{ width: `${review.score}%` }}
                            />
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="date-cell">
                      {formatDate(review.created_at)}
                    </td>
                    <td>
                      <Link
                        href={`/reviews/${review.id}`}
                        className="icon-button"
                        aria-label={`Open review for ${review.repository} PR ${review.pull_request_number}`}
                      >
                        <Icon name="arrow" size={17} />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            <span className="empty-icon">
              <Icon name={reviews.length ? "search" : "review"} size={28} />
            </span>
            <h3>
              {reviews.length
                ? "No matching reviews"
                : "Your first review starts here"}
            </h3>
            <p>
              {reviews.length
                ? "Try a different search or filter."
                : "Start a review of an existing pull request, or connect a repository to automate reviews."}
            </p>
            {!reviews.length && <StartReview />}
          </div>
        )}
        <div className="table-footer">
          <span>
            Showing {recent.length} of {reviews.length} reviews
          </span>
          <span>
            <Icon name="shield" size={14} />A passing review is a signal, not a
            guarantee.
          </span>
        </div>
      </section>
      {overview && (
        <div className="bottom-note">
          <Icon name="book" size={17} />
          <p>
            <strong>What am I looking at?</strong> Each review combines scanner
            findings and AI suggestions into a report. Your repository policies
            determine the final release decision.
          </p>
          <Link href="/guide">
            Take a quick tour <Icon name="arrow" size={14} />
          </Link>
        </div>
      )}
    </main>
  );
}
