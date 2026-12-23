export const WORKFLOW = "codesentinel.yml";
export const POLICY_PATH = ".github/codesentinel.json";
export const TOOL_REPOSITORY = "PurposeKnight/CodeSentinel";
export const TOOL_REF = "16a2b0e0b4a8c1c27a1d4b40915d9d65e56259f4";
export const VERSION = "0.2.1";
export const agentNames = [
  "security-agent",
  "code-review-agent",
  "testing-agent",
  "documentation-agent",
  "deployment-agent",
];
export const defaultPolicy = {
  min_security_score: 70,
  min_overall_score: 60,
  enabled_agents: agentNames,
};
export type NativePolicy = typeof defaultPolicy;

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function mode() {
  if (process.env.SENTINEL_MODE === "external") return "external";
  if (process.env.SENTINEL_MODE === "demo") return "demo";
  const githubReady = Boolean(
    process.env.GITHUB_CLIENT_ID &&
    process.env.GITHUB_CLIENT_ID !== "mock-client-id" &&
    process.env.GITHUB_CLIENT_SECRET &&
    (process.env.SESSION_SECRET?.length || 0) >= 32,
  );
  const googleReady = Boolean(
    process.env.GOOGLE_CLIENT_ID &&
    process.env.GOOGLE_CLIENT_SECRET &&
    (process.env.SESSION_SECRET?.length || 0) >= 32,
  );
  return githubReady || googleReady ? "github" : "demo";
}
export function githubReady() {
  return Boolean(
    process.env.GITHUB_CLIENT_ID &&
      process.env.GITHUB_CLIENT_ID !== "mock-client-id" &&
      process.env.GITHUB_CLIENT_SECRET &&
      (process.env.SESSION_SECRET?.length || 0) >= 32,
  );
}
export function googleReady() {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID &&
      process.env.GOOGLE_CLIENT_SECRET &&
      (process.env.SESSION_SECRET?.length || 0) >= 32,
  );
}
export function siteOrigin(request?: Request) {
  const configured =
    process.env.SITE_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : "");
  return new URL(configured || request?.url || "http://localhost:3000").origin;
}
export function validateRepository(value: unknown): string {
  if (
    typeof value !== "string" ||
    !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(value)
  )
    throw new ApiError(
      400,
      "Use a GitHub repository in owner/repository format.",
    );
  return value;
}
export function validatePolicy(input: unknown): NativePolicy {
  if (!input || typeof input !== "object")
    throw new ApiError(400, "Invalid repository settings.");
  const data = input as Record<string, unknown>;
  for (const field of ["min_security_score", "min_overall_score"]) {
    if (
      !Number.isInteger(data[field]) ||
      Number(data[field]) < 0 ||
      Number(data[field]) > 100
    )
      throw new ApiError(
        400,
        "Policy scores must be whole numbers between 0 and 100.",
      );
  }
  const enabled = data.enabled_agents;
  if (
    !Array.isArray(enabled) ||
    !enabled.every((item) => agentNames.includes(item)) ||
    !enabled.some((item) => item !== "deployment-agent")
  )
    throw new ApiError(400, "Enable at least one valid analysis agent.");
  return {
    min_security_score: Number(data.min_security_score),
    min_overall_score: Number(data.min_overall_score),
    enabled_agents: [...new Set(enabled)],
  };
}
