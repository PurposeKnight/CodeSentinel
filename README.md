# CodeSentinel

**Pull request reviews on Vercel + GitHub Actions. No separate backend hosting.**

The dashboard handles GitHub sign-in, repository setup, review dispatch, and report browsing. GitHub Actions runs the scanners when a PR opens or changes and stores reports as workflow artifacts. No FastAPI server, PostgreSQL, Redis, RabbitMQ, Docker host, or always-on workers are required for this deployment.

![CodeSentinel workspace](docs/images/overview.png)

## Start immediately

The deployed app works as an interactive demo with **zero environment variables**. Choose **Explore the demo workspace** to try repository controls, policies, simulated reviews, report downloads, and diagnostics. Demo data is stored in an HTTP-only browser cookie; sign out to reset it. Demo findings are samples, not scans of real PRs.

Local development needs only Node.js 20.9+ (Node 22 recommended):

```bash
npm --prefix frontend ci
npm run demo
```

Open http://localhost:3000. Use `npm.cmd` in Windows PowerShell if script execution policy blocks `npm.ps1`. Python and Docker are not needed to run the dashboard or demo.

## Enable real GitHub reviews

### 1. Configure sign-in once

Create a GitHub OAuth application in **GitHub Settings ? Developer settings ? OAuth Apps**:

- Homepage: your dashboard URL, for example `https://code-sentinel-one.vercel.app`.
- Authorization callback: `https://code-sentinel-one.vercel.app/api/v1/auth/callback`.

In **Vercel ? Project ? Settings ? Environment Variables**, add:

| Variable | Value |
| --- | --- |
| `GITHUB_CLIENT_ID` | Your OAuth application's client ID |
| `GITHUB_CLIENT_SECRET` | Your OAuth application's client secret |
| `SESSION_SECRET` | At least 32 randomly generated characters |
| `SITE_URL` | Your stable dashboard URL, without a trailing path |

Generate a session secret locally:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Redeploy after adding the variables. **No `API_URL` is needed.** Remove an old backend URL setting. GitHub and session secrets stay server-side; never use `NEXT_PUBLIC_` names for them. Without complete OAuth configuration the application safely stays in labeled demo mode.

### 2. Connect a repository

1. Sign in with GitHub. Authorization requests repository and workflow scopes.
2. Choose **Connect** on a repository you administer.
3. Open and merge the generated setup PR. It adds `.github/workflows/codesentinel.yml` and `.github/codesentinel.json`.
4. Open/update a pull request or choose **New review** in the dashboard.

The installed workflow calls the scanner engine at a pinned commit of this repository. It never executes PR code or installs the PR's project dependencies. Setup, disconnection, and policy changes are delivered as reviewable PRs, rather than silently changing the default branch. Refresh the repository list after merging setup changes.

### 3. Read and act on the report

- The dashboard shows queued, running, passed, and failed workflows.
- Completed reports contain scanner findings, suggested next steps, agent status, and scores.
- Reports are stored as GitHub Actions artifacts for **14 days**. Export JSON to keep a longer-lived copy.
- GitHub receives a summary comment when the workflow's permissions allow it.
- To block merging on failed reviews, configure the CodeSentinel workflow as a required check in GitHub branch protection. CodeSentinel does not deploy your application.

## What runs in a review

| Check | Implementation |
| --- | --- |
| Security | Bandit, Gitleaks, Semgrep, Trivy, and applicable pinned Python dependency audits |
| Code quality | Static structure checks for oversized source files/functions and Python syntax |
| Tests | Conventional test-file discovery and recommendations; no test execution or measured coverage |
| Documentation | Root README presence and Python docstring ratio in sampled files |
| Release gate | Minimum scores and successful enabled analysis |

No paid AI provider is required. Quality and documentation scores use transparent heuristics, not an LLM. Performance is not benchmarked and remains unscored.

Security starts at 100 and subtracts 25 per critical, 15 per high, and 5 per medium finding, down to zero. Overall quality averages available category scores. Defaults are 70 security and 60 overall. A missing/failed scanner fails security analysis instead of returning a clean report. Scanner processes have a three-minute timeout and do not inherit OAuth or notification credentials.

Python dependency audits accept a fully pinned root `requirements.txt` without URL or installation directives. They do not resolve or install project packages. Trivy handles applicable lockfiles and configuration. Source heuristics sample up to 500 source/documentation files; their scope is included in each report.

Optional Slack summaries use the **`CODESENTINEL_SLACK_WEBHOOK` repository Actions secret**. Do not put webhook credentials in the public policy file. Fork PRs may need maintainer approval; fork token restrictions can prevent summary comments or secret-backed notifications while the scan artifact remains available.

## Hosting and usage limits

Deploy `frontend` as a Next.js project on Vercel. The UI and API route handlers run together; GitHub Actions provides the ephemeral scanning compute. Standard runners for public repositories are free. Private repository compute and artifact storage have GitHub plan allowances; Vercel also has usage limits. This avoids a separate hosting subscription, not every possible platform charge.

See the [Vercel setup guide](docs/deploy-vercel.md) and [architecture](docs/architecture.md).

## Verification

```bash
npm --prefix frontend run lint
npm --prefix frontend run typecheck
npm --prefix frontend run format:check
npm --prefix frontend run test:unit
npm --prefix frontend run build
npm --prefix frontend run test:e2e
```

Browser tests start a frontend-only demo on port 3100 and exercise desktop/mobile workflows. They use installed Chrome by default. To use bundled Chromium, install it from `frontend` with `npx playwright install chromium` and set `PLAYWRIGHT_CHANNEL=chromium`. Artifacts are written to `frontend/test-results`.

The scanner engine also has Python tests:

```bash
python -m pip install pytest
python -m pytest scripts/tests -q
```

CI additionally runs real scanner tools on this repository and uploads a smoke-test report. It checks engine completeness rather than requiring this repository to have zero findings.

## Repository map

```text
frontend/src/app/          Dashboard pages and native API route handlers
frontend/src/lib/native/  OAuth sessions, stateless demo, GitHub operations and artifacts
frontend/tests/           Unit tests and desktop/mobile browser tests
scripts/action_review.py  Static review engine executed by GitHub Actions
.github/workflows/review.yml  Reusable scanner / notification / gate workflow
scripts/dev.mjs           Frontend-only local launcher
backend/                  Optional legacy FastAPI / queue implementation
```

The legacy backend remains available for existing Docker installations. It is used only when `SENTINEL_MODE=external` and `API_URL` is explicitly configured. It is not required by the default Vercel deployment.
