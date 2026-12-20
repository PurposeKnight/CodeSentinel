# CodeSentinel

**A second set of eyes on every pull request.**

CodeSentinel brings security scans, AI assisted code reviews, test recommendations, and documentation feedback into one understandable report. Repository policies determine whether the review passes its release checks. Developers inspect the findings and decide what to change and merge.

![CodeSentinel workspace](docs/images/overview.png)

## What you can do

- Connect GitHub repositories and review new or updated pull requests automatically.
- Start a review of an existing pull request from the dashboard.
- Follow individual agents as they work and inspect findings by severity.
- Read explanations and suggested fixes, and download the complete report as JSON.
- Choose agents and minimum security / overall scores for each repository.
- Receive GitHub review comments and optional Slack summaries in a configured installation.
- Check service connectivity and worker heartbeats.

The application includes a **disposable demo workspace** so you can explore every main screen and interaction without accounts, API keys, scanners, Docker, or external services.

## Quick start: interactive demo

Requirements: Python 3.11+ and Node.js 20.9+ (Node 22 recommended). Run commands from the repository root.

### Windows PowerShell

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -e "./backend[dev]"
npm.cmd --prefix frontend ci
npm.cmd run demo
```

### macOS / Linux

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -e './backend[dev]'
npm --prefix frontend ci
npm run demo
```

Open **http://localhost:3000** and choose **Explore the demo workspace**. The demo includes sample passed and blocked reviews. Try a new review, change a repository policy, inspect the release decision, export a report, and check diagnostics. Stop both servers with Ctrl+C.

Demo data is stored in memory and resets when the backend restarts. All demo findings and agent activity are simulated. Demo actions do not create GitHub webhooks, scan repositories, send notifications, or deploy code.

## Deploy on Vercel

Import the **frontend** as a Next.js project with Root Directory `frontend`. The API, workers, and databases require their own deployment. Set Vercel's server-side `API_URL` to the public HTTPS backend origin. See the [step-by-step Vercel deployment guide](docs/deploy-vercel.md) for import settings, backend hosting, and GitHub OAuth configuration.

## Run the full stack

1. Install Docker with Compose.
2. Copy `.env.example` to `.env` in the repository root.
3. Configure the integrations described below and keep `DEMO_MODE=false`.
4. Start the stack:

```bash
docker compose up --build
```

The dashboard is at http://localhost:3000 and the backend API documentation is at http://localhost:8000/docs. PostgreSQL, Redis, RabbitMQ, the API, and six workers run as separate services. Database and queue state use Docker volumes. The frontend runs a production build as an unprivileged user.

### GitHub integration

Create a GitHub OAuth application and set:

```dotenv
GITHUB_CLIENT_ID=your-oauth-client-id
GITHUB_CLIENT_SECRET=your-oauth-client-secret
GITHUB_REDIRECT_URI=https://your-public-dashboard/api/v1/auth/callback
FRONTEND_URL=https://your-public-dashboard
GITHUB_TOKEN=your-service-token
GITHUB_WEBHOOK_SECRET=your-random-webhook-secret
APP_ENV=production
SESSION_COOKIE_SECURE=true
```

The dashboard proxies API requests through its own origin. `API_URL` is a server-side URL; Compose sets it to `http://api:8000`. Browsers do not need access to container hostnames or a separately exposed API.

The OAuth token lists repositories and manages webhooks for the signed-in user. Repository settings require repository administrator permission. The service token is used by workers to clone private repositories and publish review comments; it must have access to each repository you review. GitHub's webhook destination is derived from the origin of `GITHUB_REDIRECT_URI`, so that origin must forward `/api/v1/webhooks/github` to the application and be reachable by GitHub.

The example environment enables local mock login. That login is only available with `APP_ENV=local`, `development`, or `test` and no real OAuth client ID. In production, a missing OAuth configuration returns an error instead of allowing mock access.

### AI analysis

```dotenv
OPENAI_API_KEY=your-key
OPENAI_MODEL=your-provider-model
# OPENAI_API_BASE=https://your-openai-compatible-provider/v1
```

The placeholder `mock-key` returns labeled sample AI reports. Sample reports cannot authorize a live release check. Set a real key for live analysis. Invalid or missing AI scores fail the analysis instead of defaulting to a perfect score.

Code review uses the complete pull request diff against its actual target branch, including multiple commits. Test and documentation analysis receive bounded source excerpts (up to 40 files / 60,000 characters), rather than inferring quality from filenames alone. These are recommendations, not measured test coverage; the testing agent does not execute the repository's test suite.

### Scanner behavior

The worker image includes Bandit, Gitleaks, Semgrep, Trivy, and pip-audit. Missing executables, invalid reports, failed scanners, and scanner timeouts fail security analysis. Each scanner has a three-minute timeout. No applicable Python dependencies is an intentional pip-audit skip; Python projects currently need a root `requirements.txt` export. Unsupported dependency manifests fail explicitly instead of auditing the worker's own installed packages.

Security starts at 100, subtracting 25 per critical, 15 per high, and 5 per medium finding, with a floor of zero. Overall quality is the integer average of available category scores. Defaults are 70 security and 60 overall. A failed enabled agent blocks release checks regardless of the remaining scores.

### Notifications and release checks

Set `SLACK_WEBHOOK_URL` globally or supply an HTTPS Slack incoming webhook in repository settings. GitHub notifications use `GITHUB_TOKEN`.

**Deployment triggers and rollback are simulations in this version.** The gate evaluates real review scores and reports its decision, but it does not deploy to a cloud provider or configure GitHub branch protection. Integrate your deployment pipeline and required GitHub checks before using it as a production deployment authority. Email delivery is not implemented.

## Tests and checks

```powershell
# Windows; run from the repository root
.\.venv\Scripts\python -m pytest backend/tests -q
.\.venv\Scripts\python -m ruff check backend
npm.cmd --prefix frontend run lint
npm.cmd --prefix frontend run typecheck
npm.cmd --prefix frontend run build
npm.cmd --prefix frontend run test:e2e
```

On macOS/Linux use `.venv/bin/python` and `npm` in place of the Windows commands. Browser tests start the demo servers automatically and exercise desktop and mobile workflows. They use installed Chrome by default. To use bundled Chromium, run `npx playwright install chromium` from `frontend` and set `PLAYWRIGHT_CHANNEL=chromium`. Screenshots and failure traces are written to `frontend/test-results` and are ignored by Git.

## Repository map

```text
backend/app/
  api/                Authentication, repository, review, webhook, health APIs
  domain/             Review/task models and infrastructure contracts
  services/           Planning, analysis orchestration, release checks
  infrastructure/     PostgreSQL, queues, scanner adapters, Git/AI clients, demo
  workers/            Planner, security, code review, testing, docs, release
backend/tests/        Unit and complete demo workflow tests
frontend/src/
  app/                Pages and same-origin API proxy
  components/         Dashboard, reports, repository settings, diagnostics
  lib/                Shared API helpers and types
frontend/tests/e2e/   Browser workflow and mobile layout tests
scripts/dev.mjs       Cross-platform local/demo launcher
```

See [architecture and integration boundaries](docs/architecture.md) for the request flow and operational notes.
