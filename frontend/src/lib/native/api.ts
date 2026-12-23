import { randomBytes, timingSafeEqual } from "node:crypto";
import {
  ApiError,
  VERSION,
  defaultPolicy,
  githubReady,
  googleReady,
  mode,
  siteOrigin,
  validatePolicy,
  validateRepository,
} from "./config";
import {
  addDemoReview,
  demoRepositories,
  demoReviews,
  newDemo,
  readDemo,
  saveDemo,
} from "./demo";
import { cookie, readSession, sealSession, setCookie } from "./session";
import {
  clearGitHubCache,
  getReview,
  github,
  installed,
  listRepositories,
  listReviews,
  readPolicy,
  repositoryAccess,
  setupPullRequest,
  startReview,
} from "./github";

function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "cache-control": "no-store" },
  });
}
function redirect(url: string) {
  return new Response(null, {
    status: 303,
    headers: { location: url, "cache-control": "no-store" },
  });
}
async function body(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (text.length > 16_000) throw new ApiError(413, "Request is too large.");
  try {
    const value = JSON.parse(text);
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw new Error();
    return value;
  } catch {
    throw new ApiError(400, "Use a valid JSON object.");
  }
}
function newDemoResponse(request: Request) {
  const response = redirect(`${siteOrigin(request)}/`);
  saveDemo(response, request, newDemo());
  return response;
}

export async function handleNativeApi(
  request: Request,
  segments: string[],
): Promise<Response> {
  try {
    const path = "/" + segments.join("/");
    const method = request.method;
    if (!["GET", "POST"].includes(method))
      throw new ApiError(405, "Method not supported.");
    if (method === "POST") {
      const origin = request.headers.get("origin");
      if (
        origin &&
        ![new URL(request.url).origin, siteOrigin(request)].includes(origin)
      )
        throw new ApiError(403, "Request origin is not allowed.");
    }
    const demo = readDemo(request);
    if (path === "/config" && method === "GET")
      return json({
        demo_mode: Boolean(demo) || mode() === "demo",
        local_login: false,
        version: VERSION,
        hosting_mode: "github-actions",
        github_ready: githubReady(),
        google_ready: googleReady(),
        callback_url: `${siteOrigin(request)}/api/v1/auth/callback`,
        setup_required: mode() === "demo",
      });
    if (path === "/auth/demo" && method === "GET")
      return newDemoResponse(request);
    if (path === "/auth/login" && method === "GET") {
      if (!githubReady())
        return redirect(
          `${siteOrigin(request)}/login?error=github_unconfigured`,
        );
      const state = randomBytes(32).toString("base64url");
      const params = new URLSearchParams({
        client_id: process.env.GITHUB_CLIENT_ID!,
        redirect_uri: `${siteOrigin(request)}/api/v1/auth/callback`,
        scope: "repo workflow read:user",
        state,
      });
      const response = redirect(
        `https://github.com/login/oauth/authorize?${params}`,
      );
      setCookie(response, request, "oauth_state", state, 600);
      return response;
    }
    if (path === "/auth/google" && method === "GET") {
      if (!googleReady())
        return redirect(
          `${siteOrigin(request)}/login?error=google_unconfigured`,
        );
      const state = randomBytes(32).toString("base64url");
      const params = new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID!,
        redirect_uri: `${siteOrigin(request)}/api/v1/auth/google/callback`,
        response_type: "code",
        scope: "openid email profile",
        access_type: "offline",
        state,
      });
      const response = redirect(
        `https://accounts.google.com/o/oauth2/v2/auth?${params}`,
      );
      setCookie(response, request, "oauth_state", state, 600);
      return response;
    }
    if (path === "/auth/callback" && method === "GET") {
      const query = new URL(request.url).searchParams;
      if (!githubReady())
        throw new ApiError(
          503,
          "Configure GitHub OAuth to sign in. Use the demo to explore without an account.",
        );
      const state = query.get("state") || "",
        expected = cookie(request, "oauth_state");
      if (
        !/^[A-Za-z0-9_-]{43}$/.test(state) ||
        !/^[A-Za-z0-9_-]{43}$/.test(expected) ||
        !timingSafeEqual(Buffer.from(state), Buffer.from(expected))
      )
        throw new ApiError(
          400,
          "Invalid or expired OAuth state. Start sign-in again.",
        );
      if (!query.get("code") || query.get("error"))
        throw new ApiError(400, "GitHub authorization was not completed.");
      const tokenResponse = await fetch(
        "https://github.com/login/oauth/access_token",
        {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            client_id: process.env.GITHUB_CLIENT_ID,
            client_secret: process.env.GITHUB_CLIENT_SECRET,
            code: query.get("code"),
            redirect_uri: `${siteOrigin(request)}/api/v1/auth/callback`,
          }),
          signal: AbortSignal.timeout(12000),
        },
      );
      const token = await tokenResponse.json();
      if (!tokenResponse.ok || typeof token.access_token !== "string")
        throw new ApiError(
          400,
          "GitHub did not return an access token. Check the OAuth application configuration.",
        );
      const profile = await github<{
        id: number;
        login: string;
        avatar_url: string;
      }>(token.access_token, "/user");
      const response = redirect(`${siteOrigin(request)}/`);
      setCookie(
        response,
        request,
        "session_token",
        await sealSession(
          {
            user: {
              id: String(profile.id),
              username: profile.login,
              avatar_url: profile.avatar_url,
            },
            token: token.access_token,
          },
          Number.isInteger(token.expires_in) ? token.expires_in : 28_800,
        ),
      );
      setCookie(response, request, "oauth_state", "", 0);
      return response;
    }
    if (path === "/auth/google/callback" && method === "GET") {
      const query = new URL(request.url).searchParams;
      const state = query.get("state") || "";
      const expected = cookie(request, "oauth_state");
      if (!googleReady())
        throw new ApiError(503, "Google sign-in is not configured.");
      if (
        !/^[A-Za-z0-9_-]{43}$/.test(state) ||
        !/^[A-Za-z0-9_-]{43}$/.test(expected) ||
        !timingSafeEqual(Buffer.from(state), Buffer.from(expected))
      )
        throw new ApiError(
          400,
          "Invalid or expired Google OAuth state. Start sign-in again.",
        );
      if (!query.get("code") || query.get("error"))
        throw new ApiError(400, "Google authorization was not completed.");
      const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: process.env.GOOGLE_CLIENT_ID!,
          client_secret: process.env.GOOGLE_CLIENT_SECRET!,
          code: query.get("code")!,
          grant_type: "authorization_code",
          redirect_uri: `${siteOrigin(request)}/api/v1/auth/google/callback`,
        }),
        signal: AbortSignal.timeout(12000),
      });
      const token = await tokenResponse.json();
      if (!tokenResponse.ok || typeof token.access_token !== "string")
        throw new ApiError(
          400,
          "Google did not return an access token. Check the OAuth configuration.",
        );
      const profileResponse = await fetch(
        "https://openidconnect.googleapis.com/v1/userinfo",
        {
          headers: { Authorization: `Bearer ${token.access_token}` },
          signal: AbortSignal.timeout(12000),
        },
      );
      const profile = await profileResponse.json();
      if (!profileResponse.ok || typeof profile.sub !== "string")
        throw new ApiError(400, "Google did not return a valid user profile.");
      const response = redirect(`${siteOrigin(request)}/`);
      setCookie(
        response,
        request,
        "session_token",
        await sealSession(
          {
            user: {
              id: `google:${profile.sub}`,
              username:
                profile.name || profile.email?.split("@")[0] || "google-user",
              avatar_url:
                typeof profile.picture === "string" ? profile.picture : null,
            },
            token: token.access_token,
          },
          Number.isInteger(token.expires_in) ? token.expires_in : 28_800,
        ),
      );
      setCookie(response, request, "oauth_state", "", 0);
      return response;
    }
    if (path === "/auth/logout" && method === "POST") {
      const response = json({ success: true });
      setCookie(response, request, "session_token", "", 0);
      setCookie(response, request, "oauth_state", "", 0);
      return response;
    }
    if (demo) {
      if (path === "/auth/me" && method === "GET")
        return json({ id: "demo", username: "demo-user", avatar_url: null });
      if (path === "/repositories" && method === "GET")
        return json(
          demoRepositories.map((repo) => ({
            ...repo,
            html_url: `https://github.com/${repo.full_name}`,
            is_linked: demo.linked.includes(repo.full_name),
          })),
        );
      if (
        ["/repositories/link", "/repositories/unlink"].includes(path) &&
        method === "POST"
      ) {
        const repo = validateRepository((await body(request)).repository);
        if (!demoRepositories.some((item) => item.full_name === repo))
          throw new ApiError(400, "Choose a sample repository in demo mode.");
        const linked = path.endsWith("/link");
        demo.linked = linked
          ? [...new Set([...demo.linked, repo])]
          : demo.linked.filter((value) => value !== repo);
        const response = json({
          success: true,
          is_linked: linked,
          message: `${repo} ${linked ? "connected" : "disconnected"} in the demo.`,
        });
        saveDemo(response, request, demo);
        return response;
      }
      const settings = path.match(
        /^\/repositories\/([^/]+)\/([^/]+)\/settings$/,
      );
      if (settings) {
        const repo = validateRepository(`${settings[1]}/${settings[2]}`);
        if (!demoRepositories.some((item) => item.full_name === repo))
          throw new ApiError(404, "Sample repository not found.");
        if (method === "GET")
          return json({
            repository: repo,
            ...(demo.policies[repo] || defaultPolicy),
          });
        demo.policies[repo] = validatePolicy(await body(request));
        const response = json({
          success: true,
          message: "Settings saved for future demo reviews.",
        });
        saveDemo(response, request, demo);
        return response;
      }
      if (path === "/reviews" && method === "GET")
        return json(demoReviews(demo));
      if (path === "/reviews" && method === "POST") {
        const data = await body(request),
          repo = validateRepository(data.repository);
        if (
          !Number.isInteger(data.pull_request_number) ||
          Number(data.pull_request_number) <= 0
        )
          throw new ApiError(400, "Enter a positive pull request number.");
        if (!demoRepositories.some((item) => item.full_name === repo))
          throw new ApiError(
            400,
            "Demo reviews use the sample repositories. Sign in with GitHub for real repositories.",
          );
        const id = addDemoReview(demo, repo, Number(data.pull_request_number));
        const response = json(
          demoReviews(demo).find((item) => item.id === id),
          202,
        );
        saveDemo(response, request, demo);
        return response;
      }
      if (path.startsWith("/reviews/") && method === "GET") {
        const review = demoReviews(demo).find(
          (item) => item.id === path.slice(9),
        );
        if (!review)
          throw new ApiError(
            404,
            "Review not found. Demo reviews reset when you sign out.",
          );
        return json(review);
      }
      if (path.startsWith("/health") && method === "GET")
        return json({
          status: "ok",
          service: "CodeSentinel on Vercel",
          version: VERSION,
          details: {
            demo: true,
            hosting_mode: "github-actions",
            dependencies: {
              functions: {
                status: "ok",
                detail: "Next.js route handlers run the application.",
              },
              github: {
                status: "simulated",
                detail: "Sample reports; no GitHub API calls.",
              },
              artifacts: {
                status: "simulated",
                detail:
                  "Demo state is stored in your browser's HTTP-only cookie.",
              },
            },
            workers: {
              "security-worker": "simulated",
              "code-review-worker": "simulated",
              "testing-worker": "simulated",
              "documentation-worker": "simulated",
              "deployment-worker": "simulated",
            },
          },
        });
      throw new ApiError(404, "Unknown API route.");
    }
    const session = await readSession(request);
    if (path === "/auth/me" && method === "GET") return json(session.user);
    if (path === "/repositories" && method === "GET") {
      if (new URL(request.url).searchParams.get("refresh") === "1")
        clearGitHubCache();
      return json(await listRepositories(session.token));
    }
    const settings = path.match(/^\/repositories\/([^/]+)\/([^/]+)\/settings$/);
    if (settings) {
      const repo = await repositoryAccess(
        session.token,
        validateRepository(`${settings[1]}/${settings[2]}`),
        true,
      );
      if (method === "GET")
        return json({
          repository: repo.full_name,
          ...(await readPolicy(session.token, repo.full_name)),
        });
      const policy = validatePolicy(await body(request));
      const setup = await setupPullRequest(session.token, repo, policy);
      return json({
        success: true,
        setup_url: setup,
        message:
          "A settings pull request is ready. Merge it to apply these policies to future reviews.",
      });
    }
    if (
      ["/repositories/link", "/repositories/unlink"].includes(path) &&
      method === "POST"
    ) {
      const repo = await repositoryAccess(
        session.token,
        validateRepository((await body(request)).repository),
        true,
      );
      const linked = await installed(session.token, repo.full_name);
      const disconnect = path.endsWith("/unlink");
      if (disconnect && !linked)
        throw new ApiError(409, "This repository is not connected.");
      const setup = await setupPullRequest(
        session.token,
        repo,
        await readPolicy(session.token, repo.full_name),
        disconnect,
      );
      return json({
        success: true,
        is_linked: linked,
        setup_url: setup,
        message: `Merge the ${disconnect ? "disconnect" : "setup"} pull request to ${disconnect ? "stop" : "enable"} automatic reviews.`,
      });
    }
    if (path === "/reviews" && method === "GET")
      return json(await listReviews(session.token));
    if (path === "/reviews" && method === "POST") {
      const data = await body(request);
      if (
        !Number.isInteger(data.pull_request_number) ||
        Number(data.pull_request_number) <= 0
      )
        throw new ApiError(400, "Enter a positive pull request number.");
      const repo = await repositoryAccess(
        session.token,
        validateRepository(data.repository),
        true,
      );
      return json(
        await startReview(
          session.token,
          repo,
          Number(data.pull_request_number),
        ),
        202,
      );
    }
    if (path.startsWith("/reviews/") && method === "GET") {
      const match = path.slice(9).match(/^([\w.-]+)~([\w.-]+)~([1-9]\d*)$/);
      if (!match) throw new ApiError(404, "Review not found.");
      const repo = validateRepository(`${match[1]}/${match[2]}`);
      await repositoryAccess(session.token, repo);
      return json(await getReview(session.token, repo, Number(match[3])));
    }
    if (path.startsWith("/health") && method === "GET") {
      let status = "ok",
        detail = "GitHub authentication and API access are available.";
      try {
        await github(session.token, "/user");
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) throw error;
        status = "degraded";
        detail = "GitHub is temporarily unavailable or rate limited.";
      }
      return json({
        status,
        version: VERSION,
        details: {
          hosting_mode: "github-actions",
          demo: false,
          dependencies: {
            functions: {
              status: "ok",
              detail: "Authentication and API routes run on Vercel.",
            },
            github: { status: status === "ok" ? "ok" : "offline", detail },
            artifacts: {
              status: "on-demand",
              detail:
                "GitHub Actions stores reports for 14 days after each run.",
            },
          },
          workers: Object.fromEntries(
            [
              "security",
              "code-review",
              "testing",
              "documentation",
              "deployment",
            ].map((name) => [`${name}-worker`, "on-demand"]),
          ),
        },
      });
    }
    throw new ApiError(404, "Unknown API route.");
  } catch (error) {
    if (error instanceof ApiError)
      return json({ detail: error.message }, error.status);
    console.error(
      "CodeSentinel request failed",
      error instanceof Error ? error.name : "Unknown error",
    );
    return json(
      {
        detail:
          "The request could not complete. Retry, or check GitHub service availability and your configuration.",
      },
      502,
    );
  }
}
