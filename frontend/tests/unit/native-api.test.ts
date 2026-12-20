import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { zipSync, strToU8 } from "fflate";
import { parse } from "yaml";
import { handleNativeApi } from "../../src/lib/native/api";
import { defaultPolicy, TOOL_REF } from "../../src/lib/native/config";
import { readDemo, saveDemo } from "../../src/lib/native/demo";
import {
  clearGitHubCache,
  getReview,
  setupPullRequest,
  workflowYaml,
} from "../../src/lib/native/github";
import { readSession, sealSession } from "../../src/lib/native/session";

const realFetch = globalThis.fetch;
const oldEnv = { ...process.env };
beforeEach(() => {
  process.env.SENTINEL_MODE = "demo";
  process.env.SITE_URL = "https://sentinel.test";
  clearGitHubCache();
});
afterEach(() => {
  globalThis.fetch = realFetch;
  for (const key of Object.keys(process.env))
    if (!(key in oldEnv)) delete process.env[key];
  Object.assign(process.env, oldEnv);
  clearGitHubCache();
});
function request(
  path: string,
  value?: object,
  session = "",
  origin = "https://sentinel.test",
) {
  return new Request(`https://sentinel.test/api/v1${path}`, {
    method: value ? "POST" : "GET",
    headers: { cookie: session, origin, "content-type": "application/json" },
    body: value ? JSON.stringify(value) : undefined,
  });
}
function call(path: string, value?: object, session = "", origin?: string) {
  return handleNativeApi(
    request(path, value, session, origin),
    path.split("?")[0].split("/").filter(Boolean),
  );
}
function sessionCookie(response: Response) {
  const header = response.headers
    .getSetCookie()
    .find((item) => item.startsWith("session_token="));
  assert.ok(header);
  return header.split(";")[0];
}
function live() {
  delete process.env.SENTINEL_MODE;
  process.env.GITHUB_CLIENT_ID = "client";
  process.env.GITHUB_CLIENT_SECRET = "client-secret";
  process.env.SESSION_SECRET =
    "test-secret-with-more-than-thirty-two-characters";
}
async function liveCookie() {
  return `session_token=${await sealSession({ user: { id: "1", username: "alice", avatar_url: null }, token: "private-token" })}`;
}

test("demo works across isolated requests without any backend or network", async () => {
  globalThis.fetch = async () => {
    throw new Error("No network permitted");
  };
  const config = await (await call("/config")).json();
  assert.equal(config.demo_mode, true);
  assert.equal(config.hosting_mode, "github-actions");
  assert.equal((await call("/reviews")).status, 401);
  let session = sessionCookie(await call("/auth/demo"));
  assert.equal(
    (await (await call("/auth/me", undefined, session)).json()).username,
    "demo-user",
  );
  const policy = await call(
    "/repositories/PurposeKnight/CodeSentinel/settings",
    { ...defaultPolicy, min_security_score: 99 },
    session,
  );
  session = sessionCookie(policy);
  const queued = await call(
    "/reviews",
    { repository: "PurposeKnight/CodeSentinel", pull_request_number: 42 },
    session,
  );
  session = sessionCookie(queued);
  const review = await queued.json();
  assert.equal(review.status, "running");
  // Rehydrate only from the returned cookie, as a different serverless instance would.
  const state = readDemo(request("/", undefined, session))!;
  state.reviews[0].started -= 10_000;
  const response = new Response();
  saveDemo(response, request("/"), state);
  session = sessionCookie(response);
  const result = await (
    await call(`/reviews/${review.id}`, undefined, session)
  ).json();
  assert.equal(result.status, "failed");
  assert.equal(result.security_score, 95);
  assert.match(result.tasks.at(-1).reason, /threshold of 99/);
  assert.equal(
    (await call("/health/detailed", undefined, session)).status,
    200,
  );
  assert.match(
    (await call("/auth/logout", {}, session)).headers.get("set-cookie")!,
    /Max-Age=0/,
  );
});

test("cross-origin mutations and invalid policies are rejected", async () => {
  const session = sessionCookie(await call("/auth/demo"));
  assert.equal(
    (
      await call(
        "/repositories/link",
        { repository: "pallets/flask" },
        session,
        "https://evil.test",
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await call(
        "/repositories/pallets/flask/settings",
        { ...defaultPolicy, min_security_score: 101 },
        session,
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await call(
        "/reviews",
        { repository: "pallets/flask", pull_request_number: -1 },
        session,
      )
    ).status,
    400,
  );
});

test("live sessions are encrypted, scoped, and reject tampering or expiry", async () => {
  live();
  const value = await liveCookie();
  assert.ok(!value.includes("private-token"));
  assert.equal(
    (await readSession(request("/", undefined, value))).user.username,
    "alice",
  );
  await assert.rejects(
    readSession(request("/", undefined, value.slice(0, -2) + "xx")),
  );
  const expired = await sealSession(
    {
      user: { id: "1", username: "alice", avatar_url: null },
      token: "private-token",
    },
    0,
  );
  await assert.rejects(
    readSession(request("/", undefined, `session_token=${expired}`)),
  );
});

test("OAuth validates state before exchange and never exposes access tokens", async () => {
  live();
  let calls = 0;
  globalThis.fetch = async (input) => {
    calls++;
    return String(input).includes("login/oauth/access_token")
      ? Response.json({ access_token: "private-token" })
      : Response.json({ id: 1, login: "alice", avatar_url: null });
  };
  const login = await call("/auth/login");
  const state = new URL(login.headers.get("location")!).searchParams.get(
    "state",
  )!;
  const invalid = await call("/auth/callback?code=bad&state=invalid");
  assert.equal(invalid.status, 400);
  assert.equal(calls, 0);
  const callback = await call(
    `/auth/callback?code=valid&state=${state}`,
    undefined,
    `oauth_state=${state}`,
  );
  assert.equal(callback.status, 303);
  assert.equal(callback.headers.get("location"), "https://sentinel.test/");
  assert.ok(!sessionCookie(callback).includes("private-token"));
});

test("manual review dispatch queues an Actions run without inventing a finished report", async () => {
  live();
  const calls: string[] = [];
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    calls.push(url);
    if (url.endsWith("/repos/alice/project"))
      return Response.json({
        id: 1,
        name: "project",
        full_name: "alice/project",
        default_branch: "main",
        html_url: "https://github.com/alice/project",
        permissions: { admin: true, pull: true },
      });
    if (url.includes("/contents/"))
      return Response.json({
        content: Buffer.from("# Managed by CodeSentinel").toString("base64"),
      });
    if (url.endsWith("/pulls/42")) return Response.json({ number: 42 });
    if (url.endsWith("/dispatches")) {
      assert.equal(init?.method, "POST");
      assert.equal(
        JSON.parse(init?.body as string).inputs.pull_request_number,
        "42",
      );
      return new Response(null, { status: 204 });
    }
    throw new Error(`Unexpected request ${url}`);
  };
  const result = await call(
    "/reviews",
    { repository: "alice/project", pull_request_number: 42 },
    await liveCookie(),
  );
  assert.equal(result.status, 202);
  const value = await result.json();
  assert.equal(value.queued, true);
  assert.equal(value.id, undefined);
  assert.ok(calls.every((url) => url.startsWith("https://api.github.com/")));
});

test("workflow installation pins trusted code and never writes Slack credentials into Git", () => {
  const yaml = workflowYaml(defaultPolicy);
  assert.ok(yaml.includes(`review.yml@${TOOL_REF}`));
  assert.ok(yaml.includes("pull_request:"));
  assert.ok(!yaml.includes("pull_request_target"));
  assert.ok(yaml.includes("secrets.CODESENTINEL_SLACK_WEBHOOK"));
  const parsed = parse(yaml);
  assert.ok(parsed["run-name"].includes("${{"));
  assert.equal(
    parsed.jobs.review.uses,
    `PurposeKnight/CodeSentinel/.github/workflows/review.yml@${TOOL_REF}`,
  );
  assert.deepEqual(JSON.parse(parsed.jobs.review.with.policy), defaultPolicy);
});

test("repository setup creates a reviewable pull request rather than changing the default branch", async () => {
  const mutations: { url: string; body: Record<string, unknown> }[] = [];
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (init?.method)
      mutations.push({ url, body: JSON.parse(String(init.body)) });
    if (url.includes("/git/ref/heads/"))
      return Response.json({ object: { sha: "a".repeat(40) } });
    if (url.includes("/git/commits/") && !init?.method)
      return Response.json({ tree: { sha: "b".repeat(40) } });
    if (url.endsWith("/git/trees"))
      return Response.json({ sha: "c".repeat(40) });
    if (url.endsWith("/git/commits"))
      return Response.json({ sha: "d".repeat(40) });
    if (url.includes("/git/refs/heads/")) return Response.json({});
    if (url.includes("/pulls?")) return Response.json([]);
    if (url.endsWith("/pulls"))
      return Response.json({
        html_url: "https://github.com/alice/project/pull/1",
      });
    throw new Error(url);
  };
  const url = await setupPullRequest(
    "private-token",
    {
      id: 1,
      name: "project",
      full_name: "alice/project",
      html_url: "https://github.com/alice/project",
      description: null,
      default_branch: "main",
    },
    defaultPolicy,
  );
  assert.equal(url, "https://github.com/alice/project/pull/1");
  assert.ok(!mutations.some((item) => item.url.endsWith("/refs/heads/main")));
  const pr = mutations.find((item) => item.url.endsWith("/pulls"))!;
  assert.equal(pr.body.head, "codesentinel/setup");
  assert.equal(pr.body.base, "main");
});

test("artifact report is identity-checked and OAuth credentials never follow its redirect", async () => {
  const report = {
    id: "alice~project~123",
    repository: "alice/project",
    pull_request_number: 42,
    status: "completed",
    score: 90,
    security_score: 90,
    architecture_score: 90,
    performance_score: null,
    documentation_score: 90,
    tasks: [],
    created_at: "2026-01-01",
    updated_at: "2026-01-01",
  };
  const archive = zipSync({ "report.json": strToU8(JSON.stringify(report)) });
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.endsWith("/actions/runs/123"))
      return Response.json({
        id: 123,
        path: ".github/workflows/codesentinel.yml",
        status: "completed",
        html_url: "https://github.com/alice/project/actions/runs/123",
      });
    if (url.endsWith("/artifacts"))
      return Response.json({
        artifacts: [
          {
            id: 7,
            name: "codesentinel-report",
            expired: false,
            size_in_bytes: archive.length,
          },
        ],
      });
    if (url.endsWith("/7/zip"))
      return new Response(null, {
        status: 302,
        headers: {
          location: "https://results.blob.core.windows.net/report.zip",
        },
      });
    assert.equal(url, "https://results.blob.core.windows.net/report.zip");
    assert.equal(init?.headers, undefined);
    return new Response(archive);
  };
  const result = await getReview("private-token", "alice/project", 123);
  assert.equal(result.score, 90);
});
