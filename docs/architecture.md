# Architecture

CodeSentinel is a Next.js dashboard backed by a FastAPI application and independent RabbitMQ consumers. PostgreSQL owns durable reviews, agent tasks, users, sessions, and repository policies. Redis stores connected repository names and short-lived worker heartbeats.

## Review lifecycle

```mermaid
flowchart LR
    A[GitHub webhook or manual review] --> B[Plan enabled agents]
    B --> C[Save complete task plan]
    C --> D[RabbitMQ]
    D --> E[Security]
    D --> F[Code quality]
    D --> G[Test recommendations]
    D --> H[Documentation]
    E & F & G & H --> I[Review coordinator]
    I --> J{Analysis complete and gates pass?}
    J -->|No| K[Failed review with reasons]
    J -->|Yes| L[Simulated deployment and health probe]
    L --> M[Final report]
    K --> M
    M --> N[Dashboard / GitHub / Slack]
```

The planner persists every analysis task before publishing the first one. This prevents a fast consumer from finalizing an incomplete plan. Individual workers atomically update only their own score columns before marking a task complete. A PostgreSQL advisory lock serializes coordinator decisions for a review across worker processes. Failed analysis cannot pass a release check. The API permits a manual review without a connected webhook.

## Authentication and access

OAuth login uses a short-lived, HTTP-only state cookie. Callback state is verified before exchanging the authorization code. Sessions expire after seven days. Session cookies are HTTP-only and can be marked Secure for HTTPS deployments. Mock login is restricted to local development environments. APIs verify session expiry; review access is checked against GitHub repository permissions, and repository settings require administrator permission.

The frontend uses a server-side API URL for page data and proxies browser requests through `/api/v1`. This preserves same-origin cookies and supports container networking without exposing internal hostnames to browsers.

GitHub OAuth user tokens manage repository webhooks. A configured service token authenticates worker clones and publishes GitHub reviews. These are separate roles. The service token must be authorized for every private repository being scanned. Database tokens are currently stored in plaintext; protect database access and integrate an encrypted credential store before a shared production deployment.

## Analysis boundaries

Security analysis runs five scanner adapters concurrently. Operational errors fail the analysis instead of producing empty success reports. Scanner processes have a timeout and are terminated on timeout/cancellation. pip-audit targets the checked-out repository's requirements file, not the worker environment. Gitleaks output is redacted.

GitHub PR metadata pins the reviewed head and base commits. A three-dot diff includes the complete PR relative to its target branch. AI score schemas reject missing, out-of-range, or non-integer values. Documentation and test recommendations are based on bounded source excerpts; they do not measure coverage or run tests. Treat suggested fixes as proposals for developer review.

## Release and notification boundaries

Repository policies choose agents and minimum scores. The release worker currently simulates deployment and rollback and probes the configured API readiness endpoint. It does not connect to a deployment provider. A failed health probe fails the release task. GitHub comments and Slack summaries are notifications; branch protection and required CI checks must be configured separately.

Coordinator state is persisted before external notifications. A notification failure does not undo the saved report. Durable notification retries/outbox delivery and webhook replay deduplication remain operational extensions. This is an application baseline, not a claim of production high availability.

## Demo mode

`DEMO_MODE=true` in a local environment substitutes an in-memory repository and simulated task publisher. It keeps the same authentication, review, policy, and report APIs, but makes no external GitHub, scanner, AI, Slack, or deployment calls. Sample reviews are seeded on startup. The UI labels this mode and its simulated diagnostics. Restarting the API resets the workspace.

## Service entry points

- API: `uvicorn app.main:create_app --factory`
- Planner: `python -m app.workers.planner_worker`
- Agents: `python -m app.workers.{security,code_review,testing,documentation,deployment}_worker`
- Frontend development/demo launcher: `npm run demo` from the repository root

Compose owns full-stack configuration. The API and each worker need PostgreSQL and RabbitMQ; heartbeats also need Redis. Liveness is `/health`; readiness is `/health/ready`; detailed diagnostics are `/api/v1/health/detailed`.
