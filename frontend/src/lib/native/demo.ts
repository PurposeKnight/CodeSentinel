import { randomUUID } from "node:crypto";
import type { AgentTask, Review } from "../types";
import { defaultPolicy, type NativePolicy } from "./config";
import { cookie, setCookie } from "./session";

export const demoRepositories = [
  {
    id: 1,
    name: "CodeSentinel",
    full_name: "PurposeKnight/CodeSentinel",
    description: "Pull request reviews and clear release decisions.",
  },
  {
    id: 2,
    name: "flask",
    full_name: "pallets/flask",
    description: "A lightweight Python web application framework.",
  },
  {
    id: 3,
    name: "requests",
    full_name: "psf/requests",
    description: "HTTP for humans. A friendly Python networking library.",
  },
];
export interface DemoState {
  version: 1;
  started: number;
  linked: string[];
  policies: Record<string, NativePolicy>;
  reviews: {
    id: string;
    repository: string;
    pr: number;
    started: number;
    policy: NativePolicy;
  }[];
}
export function newDemo(): DemoState {
  return {
    version: 1,
    started: Date.now(),
    linked: demoRepositories.slice(0, 2).map((repo) => repo.full_name),
    policies: {},
    reviews: [],
  };
}
export function readDemo(request: Request): DemoState | null {
  const value = cookie(request, "session_token");
  if (!value.startsWith("demo.")) return null;
  try {
    const data = JSON.parse(
      Buffer.from(value.slice(5), "base64url").toString("utf8"),
    );
    if (
      data.version !== 1 ||
      !Number.isFinite(data.started) ||
      Date.now() - data.started > 28_800_000 ||
      !Array.isArray(data.linked) ||
      !Array.isArray(data.reviews) ||
      data.reviews.length > 4 ||
      typeof data.policies !== "object" ||
      Object.keys(data.policies).length > 4
    )
      return null;
    return data;
  } catch {
    return null;
  }
}
export function saveDemo(
  response: Response,
  request: Request,
  state: DemoState,
) {
  const value = `demo.${Buffer.from(JSON.stringify(state)).toString("base64url")}`;
  if (value.length > 3700)
    throw new Error("Demo workspace is full. Sign out to reset it.");
  setCookie(response, request, "session_token", value);
}
export function demoReport(
  agent: string,
  blocked = false,
): AgentTask["report"] {
  if (agent === "security-agent")
    return {
      demo: true,
      findings: [
        {
          scanner: "bandit",
          severity: blocked ? "high" : "medium",
          file: "app/api.py",
          line: 28,
          description: "Sample finding: an upstream request has no timeout.",
          explanation:
            "A slow upstream service could keep a worker busy indefinitely.",
          recommendation: "Set a network timeout and handle connection errors.",
          code_fix: "response = await client.get(url, timeout=10.0)",
        },
      ],
    };
  if (agent === "code-review-agent")
    return {
      demo: true,
      findings: [
        {
          file: "app/services/reviews.py",
          severity: "low",
          explanation:
            "Sample suggestion: separate validation from persistence.",
          recommendation: "Use a dedicated request schema.",
        },
      ],
    };
  if (agent === "testing-agent")
    return {
      demo: true,
      findings: [
        {
          file: "tests/test_reviews.py",
          test_status: "partial",
          explanation: "Sample test recommendations.",
          recommendations: [
            "Test an expired session.",
            "Test scanner failure.",
          ],
        },
      ],
    };
  return { demo: true, findings: [] };
}
function report(
  id: string,
  repository: string,
  pr: number,
  started: number,
  policy: NativePolicy,
  forcedBlocked = false,
  sample = false,
): Review {
  const elapsed = sample ? 10_000 : Date.now() - started;
  const security = forcedBlocked ? 50 : 95;
  const scores = {
    security_score: policy.enabled_agents.includes("security-agent")
      ? security
      : null,
    architecture_score: policy.enabled_agents.includes("code-review-agent")
      ? 88
      : null,
    performance_score: policy.enabled_agents.includes("code-review-agent")
      ? 82
      : null,
    documentation_score: policy.enabled_agents.includes("documentation-agent")
      ? 92
      : null,
  };
  const values = Object.values(scores).filter(
    (value): value is number => value !== null,
  );
  const overall = values.length
    ? Math.floor(values.reduce((a, b) => a + b, 0) / values.length)
    : null;
  const blocked =
    policy.enabled_agents.includes("deployment-agent") &&
    ((scores.security_score !== null && security < policy.min_security_score) ||
      (overall !== null && overall < policy.min_overall_score));
  const reason =
    scores.security_score !== null && security < policy.min_security_score
      ? `Security score is below the threshold of ${policy.min_security_score}.`
      : `Overall score is below the threshold of ${policy.min_overall_score}.`;
  const finished = elapsed >= 2600;
  const tasks = policy.enabled_agents.map((agent): AgentTask => ({
    id: `${id}-${agent}`,
    agent,
    status: !finished
      ? elapsed < 500
        ? "pending"
        : "running"
      : agent === "deployment-agent" && blocked
        ? "failed"
        : "completed",
    reason:
      agent === "deployment-agent"
        ? blocked
          ? reason
          : "Sample release checks passed. No deployment was triggered."
        : null,
    report: finished
      ? {
          ...demoReport(agent, forcedBlocked),
          ...(agent === "deployment-agent"
            ? { details: blocked ? reason : "Simulated release decision." }
            : {}),
        }
      : null,
  }));
  return {
    id,
    repository,
    pull_request_number: pr,
    status: finished ? (blocked ? "failed" : "completed") : "running",
    score: finished ? overall : null,
    ...Object.fromEntries(
      Object.entries(scores).map(([key, value]) => [
        key,
        finished ? value : null,
      ]),
    ),
    security_score: finished ? scores.security_score : null,
    architecture_score: finished ? scores.architecture_score : null,
    performance_score: finished ? scores.performance_score : null,
    documentation_score: finished ? scores.documentation_score : null,
    created_at: new Date(started).toISOString(),
    updated_at: new Date(started + Math.min(elapsed, 2600)).toISOString(),
    tasks,
  };
}
export function demoReviews(state: DemoState): Review[] {
  return [
    ...state.reviews.map((item) =>
      report(item.id, item.repository, item.pr, item.started, item.policy),
    ),
    report(
      "demo-passed",
      "PurposeKnight/CodeSentinel",
      24,
      state.started - 3_600_000,
      defaultPolicy,
      false,
      true,
    ),
    report(
      "demo-blocked",
      "pallets/flask",
      25,
      state.started - 14_400_000,
      defaultPolicy,
      true,
      true,
    ),
  ];
}
export function addDemoReview(
  state: DemoState,
  repository: string,
  pr: number,
) {
  const item = {
    id: `demo-${randomUUID()}`,
    repository,
    pr,
    started: Date.now(),
    policy: state.policies[repository] || defaultPolicy,
  };
  state.reviews = [item, ...state.reviews].slice(0, 3);
  return item.id;
}
