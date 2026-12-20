import { unzipSync, strFromU8 } from "fflate";
import type { Review, Repository } from "../types";
import {
  ApiError,
  defaultPolicy,
  POLICY_PATH,
  TOOL_REF,
  TOOL_REPOSITORY,
  validatePolicy,
  WORKFLOW,
  type NativePolicy,
} from "./config";

export interface GitHubRepo {
  id: number;
  name: string;
  full_name: string;
  html_url: string;
  description: string | null;
  default_branch: string;
  permissions?: { admin?: boolean; push?: boolean; pull?: boolean };
}
interface Content {
  content: string;
  sha: string;
}
interface Run {
  id: number;
  status: string;
  conclusion: string | null;
  display_title: string;
  created_at: string;
  updated_at: string;
  html_url: string;
  pull_requests: { number: number }[];
  repository?: GitHubRepo;
}
const readCache = new Map<
  string,
  { expires: number; value: Promise<unknown> }
>();
export function clearGitHubCache() {
  readCache.clear();
  reportCache.clear();
}
export async function github<T>(
  token: string,
  path: string,
  init?: RequestInit,
): Promise<T> {
  if (init?.method && init.method !== "GET") {
    readCache.clear();
    return githubUncached<T>(token, path, init);
  }
  const key = `${token}:${path}`;
  const previous = readCache.get(key);
  if (previous && previous.expires > Date.now())
    return previous.value as Promise<T>;
  if (readCache.size > 256) readCache.clear();
  const value = githubUncached<T>(token, path, init).catch((error) => {
    readCache.delete(key);
    throw error;
  });
  readCache.set(key, {
    expires:
      Date.now() +
      (/\/contents\/|\/user\/repos|\/git\/ref\//.test(path) ? 60_000 : 15_000),
    value,
  });
  return value;
}
async function githubUncached<T>(
  token: string,
  path: string,
  init?: RequestInit,
): Promise<T> {
  if (!path.startsWith("/") || path.startsWith("//"))
    throw new ApiError(400, "Invalid GitHub API path.");
  const response = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "CodeSentinel",
      "Content-Type": "application/json",
      ...init?.headers,
    },
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
    redirect: "error",
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const message =
      response.status === 401
        ? "GitHub authorization expired. Sign in again."
        : response.status === 404
          ? "Repository or workflow not found. Check your GitHub access."
          : response.status === 403
            ? "GitHub denied this action. Check repository permissions and API rate limits."
            : `GitHub could not complete the request: ${typeof body.message === "string" ? body.message : response.status}`;
    throw new ApiError(
      response.status === 401
        ? 401
        : response.status === 404
          ? 404
          : response.status === 403
            ? 403
            : 502,
      message,
    );
  }
  return response.status === 204 ? (undefined as T) : response.json();
}
export async function repositoryAccess(
  token: string,
  name: string,
  write = false,
) {
  const repo = await github<GitHubRepo>(token, `/repos/${name}`);
  if (!repo.permissions?.[write ? "admin" : "pull"])
    throw new ApiError(
      403,
      write
        ? "Repository administrator permission is required."
        : "You do not have access to this repository.",
    );
  return repo;
}
export async function content(token: string, repo: string, path: string) {
  try {
    return await github<Content>(token, `/repos/${repo}/contents/${path}`);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}
export async function readPolicy(
  token: string,
  repo: string,
): Promise<NativePolicy> {
  const file = await content(token, repo, POLICY_PATH);
  if (!file) return { ...defaultPolicy };
  try {
    return validatePolicy(
      JSON.parse(Buffer.from(file.content, "base64").toString("utf8")),
    );
  } catch {
    throw new ApiError(
      400,
      "The repository's .github/codesentinel.json policy is invalid.",
    );
  }
}
export async function installed(token: string, repo: string) {
  const file = await content(token, repo, `.github/workflows/${WORKFLOW}`);
  return Boolean(
    file &&
    Buffer.from(file.content, "base64")
      .toString("utf8")
      .includes("# Managed by CodeSentinel"),
  );
}
export function workflowYaml(policy: NativePolicy) {
  return `# Managed by CodeSentinel\nname: CodeSentinel review\nrun-name: 'CodeSentinel · PR #\${{ inputs.pull_request_number || github.event.pull_request.number }}'\non:\n  pull_request:\n    types: [opened, reopened, synchronize, ready_for_review]\n  workflow_dispatch:\n    inputs:\n      pull_request_number:\n        description: Pull request number to review\n        required: true\n        type: string\npermissions:\n  contents: read\n  actions: read\n  pull-requests: write\nconcurrency:\n  group: codesentinel-\${{ inputs.pull_request_number || github.event.pull_request.number }}\n  cancel-in-progress: true\njobs:\n  review:\n    uses: ${TOOL_REPOSITORY}/.github/workflows/review.yml@${TOOL_REF}\n    with:\n      pull_request_number: \${{ inputs.pull_request_number || format('{0}', github.event.pull_request.number) }}\n      tool_ref: ${TOOL_REF}\n      policy: '${JSON.stringify(policy)}'\n    secrets:\n      slack_webhook: \${{ secrets.CODESENTINEL_SLACK_WEBHOOK }}\n`;
}
export async function setupPullRequest(
  token: string,
  repo: GitHubRepo,
  policy: NativePolicy,
  disconnect = false,
) {
  const branch = "codesentinel/setup";
  let ref: { object: { sha: string } };
  try {
    ref = await github(
      token,
      `/repos/${repo.full_name}/git/ref/heads/${branch}`,
    );
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 404) throw error;
    const base = await github<{ object: { sha: string } }>(
      token,
      `/repos/${repo.full_name}/git/ref/heads/${encodeURIComponent(repo.default_branch)}`,
    );
    const created = await github<{ object: { sha: string } }>(
      token,
      `/repos/${repo.full_name}/git/refs`,
      {
        method: "POST",
        body: JSON.stringify({
          ref: `refs/heads/${branch}`,
          sha: base.object.sha,
        }),
      },
    );
    ref = created;
  }
  const commit = await github<{ tree: { sha: string } }>(
    token,
    `/repos/${repo.full_name}/git/commits/${ref.object.sha}`,
  );
  const entries = [
    {
      path: `.github/workflows/${WORKFLOW}`,
      mode: "100644",
      type: "blob",
      ...(disconnect ? { sha: null } : { content: workflowYaml(policy) }),
    },
    {
      path: POLICY_PATH,
      mode: "100644",
      type: "blob",
      ...(disconnect
        ? { sha: null }
        : { content: JSON.stringify(policy, null, 2) + "\n" }),
    },
  ];
  const tree = await github<{ sha: string }>(
    token,
    `/repos/${repo.full_name}/git/trees`,
    {
      method: "POST",
      body: JSON.stringify({ base_tree: commit.tree.sha, tree: entries }),
    },
  );
  const next = await github<{ sha: string }>(
    token,
    `/repos/${repo.full_name}/git/commits`,
    {
      method: "POST",
      body: JSON.stringify({
        message: disconnect
          ? "Disconnect CodeSentinel reviews"
          : "Configure CodeSentinel reviews",
        tree: tree.sha,
        parents: [ref.object.sha],
      }),
    },
  );
  await github(token, `/repos/${repo.full_name}/git/refs/heads/${branch}`, {
    method: "PATCH",
    body: JSON.stringify({ sha: next.sha, force: false }),
  });
  const open = await github<{ html_url: string }[]>(
    token,
    `/repos/${repo.full_name}/pulls?state=open&head=${encodeURIComponent(repo.full_name.split("/")[0] + ":" + branch)}&base=${encodeURIComponent(repo.default_branch)}`,
  );
  if (open.length) return open[0].html_url;
  const pr = await github<{ html_url: string }>(
    token,
    `/repos/${repo.full_name}/pulls`,
    {
      method: "POST",
      body: JSON.stringify({
        title: disconnect
          ? "Disconnect CodeSentinel reviews"
          : "Set up CodeSentinel pull request reviews",
        head: branch,
        base: repo.default_branch,
        body: disconnect
          ? "Removes the CodeSentinel workflow and policy. Merge to stop automatic reviews."
          : "Adds a pinned CodeSentinel Actions workflow and non-secret review policy. Merge to enable automatic and manual reviews. Scanner jobs do not receive OAuth or Slack credentials. Optional Slack notifications use the CODESENTINEL_SLACK_WEBHOOK repository Actions secret. Configure branch protection separately if this should be a required check.",
      }),
    },
  );
  return pr.html_url;
}
async function mapLimit<T, U>(
  items: T[],
  transform: (item: T) => Promise<U>,
  width = 6,
) {
  const output = new Array<U>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(width, items.length) }, async () => {
      while (next < items.length) {
        const index = next++;
        output[index] = await transform(items[index]);
      }
    }),
  );
  return output;
}
export async function listRepositories(token: string): Promise<Repository[]> {
  const repos = await github<GitHubRepo[]>(
    token,
    "/user/repos?per_page=30&sort=pushed&affiliation=owner,collaborator,organization_member",
  );
  return mapLimit(repos, async (repo) => ({
    id: repo.id,
    name: repo.name,
    full_name: repo.full_name,
    description: repo.description,
    html_url: repo.html_url,
    is_linked: await installed(token, repo.full_name),
  }));
}
export function runReview(
  repo: string,
  run: Run,
  policy = defaultPolicy,
): Review {
  const pr =
    run.pull_requests?.[0]?.number ||
    Number(run.display_title.match(/PR\s*#(\d+)/)?.[1] || 0);
  const status =
    run.status !== "completed"
      ? run.status === "queued" || run.status === "waiting"
        ? "pending"
        : "running"
      : run.conclusion === "success"
        ? "completed"
        : "failed";
  return {
    engine: "github-actions",
    id: `${repo.replace("/", "~")}~${run.id}`,
    repository: repo,
    pull_request_number: pr,
    status,
    score: null,
    security_score: null,
    architecture_score: null,
    performance_score: null,
    documentation_score: null,
    created_at: run.created_at,
    updated_at: run.updated_at,
    tasks: policy.enabled_agents.map((agent) => ({
      id: agent,
      agent,
      status: status === "completed" ? "completed" : status,
      reason:
        run.status === "completed"
          ? "No report is available. Its artifact may have expired or the workflow failed before uploading it."
          : "GitHub Actions is running this review. Findings appear when its report is uploaded.",
      report: null,
    })),
    workflow_url: run.html_url,
  };
}
const reportCache = new Map<string, { expires: number; report: Review }>();
async function readReportArtifact(
  token: string,
  repo: string,
  runId: number,
): Promise<Review | null> {
  const key = `${token}:${repo}:${runId}`;
  const previous = reportCache.get(key);
  if (previous && previous.expires > Date.now()) return previous.report;
  const report = await downloadReportArtifact(token, repo, runId);
  if (report) {
    if (reportCache.size > 100) reportCache.clear();
    reportCache.set(key, { expires: Date.now() + 120_000, report });
  }
  return report;
}
async function downloadReportArtifact(
  token: string,
  repo: string,
  runId: number,
): Promise<Review | null> {
  const data = await github<{
    artifacts: {
      id: number;
      name: string;
      expired: boolean;
      size_in_bytes: number;
    }[];
  }>(token, `/repos/${repo}/actions/runs/${runId}/artifacts`);
  const artifact = data.artifacts.find(
    (item) => item.name === "codesentinel-report" && !item.expired,
  );
  if (!artifact) return null;
  if (artifact.size_in_bytes > 4_000_000)
    throw new ApiError(502, "Review report is too large.");
  const redirect = await fetch(
    `https://api.github.com/repos/${repo}/actions/artifacts/${artifact.id}/zip`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
      },
      redirect: "manual",
      signal: AbortSignal.timeout(12000),
      cache: "no-store",
    },
  );
  if (redirect.status === 410) return null;
  if (redirect.status !== 302)
    throw new ApiError(502, "GitHub could not provide the report download.");
  const destination = new URL(redirect.headers.get("location") || "");
  if (
    destination.protocol !== "https:" ||
    ![".blob.core.windows.net", ".githubusercontent.com"].some((suffix) =>
      destination.hostname.endsWith(suffix),
    )
  )
    throw new ApiError(502, "Invalid report download location.");
  const download = await fetch(destination, {
    redirect: "error",
    signal: AbortSignal.timeout(12000),
    cache: "no-store",
  });
  if (
    !download.ok ||
    Number(download.headers.get("content-length")) > 4_000_000
  )
    throw new ApiError(502, "Report download failed.");
  const reader = download.body?.getReader();
  if (!reader) throw new ApiError(502, "Empty report download.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 4_000_000) {
      await reader.cancel();
      throw new ApiError(502, "Oversized report download.");
    }
    chunks.push(value);
  }
  const archive = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    archive.set(chunk, offset);
    offset += chunk.length;
  }
  const files = unzipSync(archive, {
    filter: (file) =>
      file.name === "report.json" && file.originalSize <= 2_000_000,
  });
  if (!files["report.json"])
    throw new ApiError(502, "The report artifact is invalid.");
  const report = JSON.parse(strFromU8(files["report.json"])) as Review;
  if (
    report.repository !== repo ||
    report.id !== `${repo.replace("/", "~")}~${runId}` ||
    !Array.isArray(report.tasks) ||
    report.tasks.length > 5 ||
    !Number.isInteger(report.pull_request_number) ||
    !["completed", "failed"].includes(report.status)
  )
    throw new ApiError(
      502,
      "Report identity or schema does not match the workflow.",
    );
  for (const value of [
    report.score,
    report.security_score,
    report.architecture_score,
    report.performance_score,
    report.documentation_score,
  ])
    if (
      value !== null &&
      (!Number.isInteger(value) || value < 0 || value > 100)
    )
      throw new ApiError(502, "Invalid scores in workflow report.");
  return report;
}
export async function getReview(
  token: string,
  repo: string,
  runId: number,
  detail = true,
) {
  const run = await github<Run>(token, `/repos/${repo}/actions/runs/${runId}`);
  if (
    !(run as Run & { path?: string }).path?.startsWith(
      `.github/workflows/${WORKFLOW}`,
    )
  )
    throw new ApiError(404, "This workflow is not a CodeSentinel review.");
  const report =
    run.status === "completed" || detail
      ? await readReportArtifact(token, repo, runId)
      : null;
  return report
    ? { ...report, workflow_url: run.html_url }
    : runReview(repo, run);
}
export async function listReviews(token: string) {
  const repos = (await listRepositories(token)).filter(
    (repo) => repo.is_linked,
  );
  const groups = await mapLimit(
    repos,
    async (repo) => {
      const data = await github<{ workflow_runs: Run[] }>(
        token,
        `/repos/${repo.full_name}/actions/workflows/${WORKFLOW}/runs?per_page=10`,
      );
      return mapLimit(
        data.workflow_runs.slice(0, 5),
        async (run) => {
          const report =
            run.status === "completed"
              ? await readReportArtifact(token, repo.full_name, run.id)
              : null;
          return report
            ? { ...report, workflow_url: run.html_url }
            : runReview(repo.full_name, run);
        },
        3,
      );
    },
    3,
  );
  return groups
    .flat()
    .sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""))
    .slice(0, 50);
}
export async function startReview(
  token: string,
  repo: GitHubRepo,
  number: number,
) {
  if (!(await installed(token, repo.full_name)))
    throw new ApiError(
      409,
      "Connect this repository and merge the setup pull request first.",
    );
  await github(token, `/repos/${repo.full_name}/pulls/${number}`);
  await github(
    token,
    `/repos/${repo.full_name}/actions/workflows/${WORKFLOW}/dispatches`,
    {
      method: "POST",
      body: JSON.stringify({
        ref: repo.default_branch,
        inputs: { pull_request_number: String(number) },
      }),
    },
  );
  return {
    queued: true,
    repository: repo.full_name,
    pull_request_number: number,
    workflow_url: `${repo.html_url}/actions/workflows/${WORKFLOW}`,
  };
}
