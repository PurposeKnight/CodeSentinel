"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import {
  agents,
  type Policy,
  type Repository,
  type RepositoryOperation,
} from "@/lib/types";
import Icon from "./Icon";
import Modal from "./Modal";
import StartReview from "./StartReview";

function Settings({
  repository,
  onClose,
  onSaved,
}: {
  repository: Repository;
  onClose: () => void;
  onSaved: (result: RepositoryOperation) => void;
}) {
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    api<Policy>(`/repositories/${repository.full_name}/settings`, {
      signal: controller.signal,
    })
      .then(setPolicy)
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message);
      });
    return () => controller.abort();
  }, [repository.full_name]);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const result = await api<RepositoryOperation>(
        `/repositories/${repository.full_name}/settings`,
        {
          method: "POST",
          body: JSON.stringify(policy),
        },
      );
      onSaved(result);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }
  const hasAnalysis = policy?.enabled_agents.some(
    (agent) => agent !== "deployment-agent",
  );
  return (
    <Modal
      title="Repository settings"
      subtitle={repository.full_name}
      onClose={() => {
        if (!saving) onClose();
      }}
    >
      <form className="form-stack" onSubmit={submit}>
        {error && (
          <div className="notice notice-error" role="alert">
            {error}
          </div>
        )}
        {policy ? (
          <>
            <div>
              <span className="section-label">RELEASE STANDARDS</span>
              <p className="release-note">
                A score below either threshold blocks the release check. A
                failed analysis also blocks it.
              </p>
            </div>
            <div className="form-row">
              <label>
                Minimum security score
                <input
                  type="number"
                  required
                  min="0"
                  max="100"
                  value={policy.min_security_score}
                  onChange={(event) =>
                    setPolicy({
                      ...policy,
                      min_security_score: Number(event.target.value),
                    })
                  }
                  disabled={saving}
                />
                <small>0–100 · default 70</small>
              </label>
              <label>
                Minimum overall score
                <input
                  type="number"
                  required
                  min="0"
                  max="100"
                  value={policy.min_overall_score}
                  onChange={(event) =>
                    setPolicy({
                      ...policy,
                      min_overall_score: Number(event.target.value),
                    })
                  }
                  disabled={saving}
                />
                <small>0–100 · default 60</small>
              </label>
            </div>
            <div>
              <span className="section-label">REVIEW AGENTS</span>
              {agents.map((agent) => (
                <label key={agent.key} className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={policy.enabled_agents.includes(agent.key)}
                    disabled={saving}
                    onChange={(event) =>
                      setPolicy({
                        ...policy,
                        enabled_agents: event.target.checked
                          ? [...policy.enabled_agents, agent.key]
                          : policy.enabled_agents.filter(
                              (value) => value !== agent.key,
                            ),
                      })
                    }
                  />
                  <span>
                    <strong>{agent.name}</strong>
                    <small>{agent.description}</small>
                  </span>
                </label>
              ))}
            </div>
            {!hasAnalysis && (
              <div className="notice notice-error">
                Enable at least one analysis agent so there is something to
                review.
              </div>
            )}
            <div className="notice">
              <span>
                Optional Slack alerts use the{" "}
                <code>CODESENTINEL_SLACK_WEBHOOK</code> Actions secret in your
                GitHub repository. Credentials are never saved in the public
                policy file.
              </span>
            </div>
            <div className="modal-actions">
              <button
                type="button"
                disabled={saving}
                className="button button-secondary"
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                className="button button-primary"
                disabled={saving || !hasAnalysis}
              >
                {saving ? "Saving…" : "Save settings"}
                <Icon name="check" size={16} />
              </button>
            </div>
          </>
        ) : (
          !error && (
            <div role="status" className="empty-state">
              <Icon name="refresh" />
              <p>Loading repository settings…</p>
            </div>
          )
        )}
      </form>
    </Modal>
  );
}

export default function RepositoryWorkspace({
  initialRepos,
}: {
  initialRepos: Repository[];
}) {
  const [repos, setRepos] = useState(initialRepos);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState<Repository | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const [setupUrl, setSetupUrl] = useState("");
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  async function toggle(repo: Repository) {
    setBusy(repo.id);
    setError("");
    setNotice("");
    try {
      const result = await api<RepositoryOperation>(
        `/repositories/${repo.is_linked ? "unlink" : "link"}`,
        {
          method: "POST",
          body: JSON.stringify({ repository: repo.full_name }),
        },
      );
      setRepos((current) =>
        current.map((item) =>
          item.id === repo.id
            ? { ...item, is_linked: result.is_linked ?? !item.is_linked }
            : item,
        ),
      );
      setNotice(result.message);
      setSetupUrl(result.setup_url || "");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }
  async function refresh() {
    setRefreshing(true);
    setError("");
    try {
      setRepos(await api<Repository[]>("/repositories?refresh=1"));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRefreshing(false);
    }
  }
  const connected = repos.filter((repo) => repo.is_linked).length;
  const shown = repos.filter(
    (repo) =>
      repo.full_name.toLowerCase().includes(search.toLowerCase()) &&
      (filter === "all" ||
        (filter === "connected" ? repo.is_linked : !repo.is_linked)),
  );
  return (
    <main className="main-wrapper">
      <header className="page-header">
        <div>
          <div className="eyebrow">GIVE YOUR CODE A SECOND SET OF EYES</div>
          <h1>Your repositories</h1>
          <p>
            Connect a repository, set your standards, and let reviews come to
            you.
          </p>
        </div>
        <button
          className="button button-secondary"
          disabled={refreshing}
          onClick={refresh}
        >
          <Icon name="refresh" size={16} />
          {refreshing ? "Refreshing…" : "Refresh repositories"}
        </button>
      </header>
      <div className="notice">
        <Icon name="branch" size={18} />
        <span>
          <strong>
            {connected} of {repos.length} repositories connected.
          </strong>{" "}
          Connect opens a setup pull request. Merge it once to enable automatic
          reviews and manual scans. Settings changes also arrive as pull
          requests.
        </span>
      </div>
      <div className="repositories-toolbar">
        <div className="filter-tabs">
          {[
            ["all", "All repositories"],
            ["connected", "Connected"],
            ["available", "Available"],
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
        <label className="search-input repo-search">
          <Icon name="search" size={16} />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Find a repository…"
            aria-label="Search repositories"
          />
        </label>
      </div>
      {error && (
        <div className="notice notice-error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="notice notice-success" role="status">
          {notice}
          {setupUrl.startsWith("https://github.com/") && (
            <a
              className="text-link"
              href={setupUrl}
              target="_blank"
              rel="noreferrer"
            >
              Open setup pull request <Icon name="external" size={14} />
            </a>
          )}
        </div>
      )}
      <section className="repository-grid">
        {shown.map((repo) => (
          <article className="repository-card panel" key={repo.id}>
            <div className="card-top">
              <div className="repo-name-row">
                <span className="repo-icon">
                  <Icon name="repo" />
                </span>
                <div>
                  <span className="repo-owner">
                    {repo.full_name.split("/")[0]}
                  </span>
                  <h2>{repo.name}</h2>
                </div>
              </div>
              <a
                className="icon-button"
                href={repo.html_url}
                target="_blank"
                rel="noreferrer"
                aria-label={`Open ${repo.full_name} on GitHub`}
              >
                <Icon name="external" size={15} />
              </a>
            </div>
            <p>
              {repo.description ||
                "No description provided. A fresh pair of eyes is always welcome."}
            </p>
            <div className="card-actions">
              <span className="connected-label">
                {repo.is_linked ? (
                  <>
                    <span />
                    Automatic reviews on
                  </>
                ) : (
                  "Not connected"
                )}
              </span>
              <div className="inline-actions">
                <button
                  className="icon-button"
                  aria-label={`Settings for ${repo.full_name}`}
                  onClick={() => setSelected(repo)}
                >
                  <Icon name="settings" size={17} />
                </button>
                <StartReview repository={repo.full_name} compact />
                <button
                  disabled={busy !== null}
                  onClick={() => toggle(repo)}
                  className={`button button-sm ${repo.is_linked ? "button-secondary" : "button-primary"}`}
                >
                  {busy === repo.id
                    ? "Updating…"
                    : repo.is_linked
                      ? "Disconnect"
                      : "Connect"}
                </button>
              </div>
            </div>
          </article>
        ))}
      </section>
      {!shown.length && (
        <div className="empty-state panel">
          <Icon name="repo" size={30} />
          <h3>
            {repos.length
              ? "No matching repositories"
              : "No repositories available"}
          </h3>
          <p>
            {repos.length
              ? "Try another search or filter."
              : "Check your GitHub repository permissions, then refresh the list."}
          </p>
        </div>
      )}
      <div className="bottom-note">
        <Icon name="shield" size={18} />
        <p>
          <strong>You set the bar.</strong> Configure security and quality
          thresholds with the settings button on each repository. At least one
          analysis agent must stay enabled.
        </p>
      </div>
      {selected && (
        <Settings
          repository={selected}
          onClose={() => setSelected(null)}
          onSaved={(result) => {
            setNotice(
              result.setup_url
                ? result.message
                : `Settings saved for ${selected.full_name}. They apply to new reviews.`,
            );
            setSetupUrl(result.setup_url || "");
            setSelected(null);
          }}
        />
      )}
    </main>
  );
}
