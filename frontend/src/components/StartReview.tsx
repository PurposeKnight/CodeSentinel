"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import type { Review } from "@/lib/types";
import Icon from "./Icon";
import Modal from "./Modal";
export default function StartReview({
  repository = "",
  compact = false,
}: {
  repository?: string;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [repo, setRepo] = useState(repository);
  const [number, setNumber] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  function changeRepository(value: string) {
    const match = value.match(
      /^https:\/\/github\.com\/([^/]+\/[^/]+)\/pull\/(\d+)/,
    );
    if (match) {
      setRepo(match[1]);
      setNumber(match[2]);
    } else setRepo(value);
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const review = await api<Review & { queued?: boolean }>("/reviews", {
        method: "POST",
        body: JSON.stringify({
          repository: repo.trim(),
          pull_request_number: Number(number),
        }),
      });
      setOpen(false);
      router.push(
        review.queued ? "/reviews?queued=1" : `/reviews/${review.id}`,
      );
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        className={`button ${compact ? "button-secondary button-sm" : "button-primary"}`}
        onClick={() => {
          setError("");
          setOpen(true);
        }}
      >
        <Icon name={compact ? "review" : "plus"} size={17} />
        {compact ? "Review a PR" : "New review"}
      </button>
      {open && (
        <Modal
          title="Start a review"
          subtitle="A second set of eyes on your next pull request."
          onClose={() => {
            if (!busy) setOpen(false);
          }}
        >
          <form onSubmit={submit} className="form-stack">
            <div className="notice">
              <Icon name="branch" size={18} />
              <span>
                Your enabled agents will analyze the pull request. You can
                follow their progress in the report.
              </span>
            </div>
            <label>
              GitHub repository
              <input
                autoFocus
                required
                value={repo}
                disabled={busy}
                onChange={(event) => changeRepository(event.target.value)}
                placeholder="owner/repository or a GitHub pull request URL"
                pattern="[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+"
              />
              <small>Paste a pull request URL to fill in both fields.</small>
            </label>
            <label>
              Pull request number
              <input
                type="number"
                min="1"
                step="1"
                required
                value={number}
                disabled={busy}
                onChange={(event) => setNumber(event.target.value)}
                placeholder="e.g. 24"
              />
            </label>
            {error && (
              <div role="alert" className="notice notice-error">
                {error}
              </div>
            )}
            <div className="modal-actions">
              <button
                type="button"
                className="button button-secondary"
                disabled={busy}
                onClick={() => setOpen(false)}
              >
                Cancel
              </button>
              <button className="button button-primary" disabled={busy}>
                {busy ? "Starting review…" : "Start review"}
                <Icon name="arrow" size={16} />
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
