"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import Icon from "./Icon";
import Status from "./Status";
interface Health {
  status: string;
  version: string;
  details: {
    demo?: boolean;
    dependencies: Record<
      string,
      { status: string; latency_ms?: number | null; detail?: string }
    >;
    workers: Record<string, string>;
  };
}
const dependencies: Record<string, [string, string]> = {
  postgres: ["PostgreSQL", "Stores reviews, reports, sessions, and policies"],
  redis: ["Redis", "Tracks repository connections and worker heartbeats"],
  rabbitmq: ["RabbitMQ", "Delivers review tasks to the right agent"],
};
const workers: Record<string, [string, string]> = {
  "planner-worker": [
    "Review planner",
    "Turns pull request events into review tasks",
  ],
  "security-worker": ["Security", "Runs the security scanner suite"],
  "code-review-worker": [
    "Code quality",
    "Reviews architecture and performance",
  ],
  "testing-worker": ["Tests", "Suggests missing test coverage"],
  "documentation-worker": ["Documentation", "Assesses project documentation"],
  "deployment-worker": [
    "Release gate",
    "Runs the release checks after analysis",
  ],
};
export default function HealthWorkspace() {
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState("");
  const [checked, setChecked] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  useEffect(() => {
    let mounted = true;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const result = await api<Health>("/health/detailed");
        if (mounted) {
          setHealth(result);
          setError("");
          setChecked(new Date().toLocaleTimeString());
        }
      } catch (err) {
        if (mounted) setError((err as Error).message);
      } finally {
        if (mounted) timer = setTimeout(refresh, 5000);
      }
    }
    void refresh();
    return () => {
      mounted = false;
      clearTimeout(timer);
    };
  }, []);
  async function refreshNow() {
    setRefreshing(true);
    try {
      setHealth(await api<Health>("/health/detailed"));
      setError("");
      setChecked(new Date().toLocaleTimeString());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRefreshing(false);
    }
  }
  const offline = health
    ? Object.values(health.details.workers).filter(
        (value) => value === "offline",
      ).length
    : 0;
  const good = health?.status === "ok" && !offline;
  return (
    <main className="main-wrapper">
      <header className="page-header">
        <div>
          <div className="eyebrow">KEEP THE REVIEW PIPELINE MOVING</div>
          <h1>System health</h1>
          <p>
            A clear view of the services and agents that power your reviews.
          </p>
        </div>
        <button
          className="button button-secondary"
          disabled={refreshing}
          onClick={refreshNow}
        >
          <Icon name="refresh" size={16} />
          {refreshing ? "Checking…" : "Check again"}
        </button>
      </header>
      {error && (
        <div role="alert" className="notice notice-error">
          {error}
          {health
            ? " Displaying the last available status."
            : " Check that the API is running."}
        </div>
      )}
      {health ? (
        <>
          <section className="panel health-summary">
            <div>
              <h2>
                {health.details.demo
                  ? "You’re exploring a demo workspace"
                  : good
                    ? "The review pipeline looks healthy"
                    : "Some services need attention"}
              </h2>
              <p>
                {health.details.demo
                  ? "Live infrastructure is not connected. Reviews use simulated agents in this environment."
                  : offline
                    ? `${offline} agent${offline === 1 ? " is" : "s are"} offline. Reviews may wait until they reconnect.`
                    : "Services are checked on every refresh. Worker heartbeats expire after 15 seconds."}
              </p>
            </div>
            <Status
              value={
                health.details.demo ? "simulated" : good ? "ok" : "offline"
              }
            />
          </section>
          <div className="health-grid">
            <section className="panel">
              <div className="section-heading">
                <h2>Core services</h2>
                <span className="count-badge">3</span>
              </div>
              {Object.entries(dependencies).map(
                ([key, [name, description]]) => {
                  const dependency = health.details.dependencies[key];
                  return (
                    <div className="health-row" key={key}>
                      <div>
                        <strong>{name}</strong>
                        <p>{description}</p>
                        {dependency?.detail && !health.details.demo && (
                          <p>{dependency.detail}</p>
                        )}
                      </div>
                      <div>
                        <Status
                          value={
                            health.details.demo
                              ? "simulated"
                              : dependency?.status || "offline"
                          }
                        />
                        {typeof dependency?.latency_ms === "number" && (
                          <div className="health-latency">
                            {dependency.latency_ms.toFixed(1)} ms
                          </div>
                        )}
                      </div>
                    </div>
                  );
                },
              )}
            </section>
            <section className="panel">
              <div className="section-heading">
                <h2>Review agents</h2>
                <span className="count-badge">6</span>
              </div>
              {Object.entries(workers).map(([key, [name, description]]) => (
                <div className="health-row" key={key}>
                  <div>
                    <strong>{name}</strong>
                    <p>{description}</p>
                  </div>
                  <Status value={health.details.workers[key] || "offline"} />
                </div>
              ))}
            </section>
          </div>
          <div className="health-footer">
            <Icon name="clock" size={14} />
            Last checked {checked} · Refreshes every 5 seconds · API v
            {health.version}
          </div>
        </>
      ) : (
        !error && (
          <div role="status" className="empty-state panel">
            <Icon name="activity" size={28} />
            <h3>Checking the review pipeline…</h3>
            <p>Connecting to service diagnostics.</p>
          </div>
        )
      )}
      <div className="bottom-note">
        <Icon name="book" size={18} />
        <p>
          <strong>Review taking longer than expected?</strong> Check for offline
          agents here. In a full installation, start the missing worker with
          Docker Compose and its heartbeat will appear automatically.
        </p>
      </div>
    </main>
  );
}
