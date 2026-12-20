"use client";
import Link from "next/link";
import Icon from "@/components/Icon";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="main-wrapper">
      <div className="empty-state panel">
        <span className="empty-icon">
          <Icon name="alert" size={28} />
        </span>
        <h1>We couldn&apos;t load this page</h1>
        <p>
          Check your connection and GitHub availability, then try again. The
          application runs with this dashboard; no separate backend is needed.
        </p>
        <div className="inline-actions">
          <button className="button button-primary" onClick={reset}>
            Try again
            <Icon name="refresh" size={16} />
          </button>
          <Link className="button button-secondary" href="/login">
            Back to sign in
          </Link>
        </div>
      </div>
    </main>
  );
}
