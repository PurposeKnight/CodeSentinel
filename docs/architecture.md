# Backend-free deployment architecture

The default application is a Next.js project deployed on Vercel. Its route handlers implement authentication, repository configuration, workflow dispatch, and report access. A reusable GitHub Actions workflow runs the static scanners. There is no separately hosted API, database, broker, or persistent worker in this path.

```mermaid
flowchart LR
  U[Developer] --> V[Vercel dashboard + native API]
  V --> O[GitHub OAuth]
  V --> P[Repository setup / policy PR]
  P --> W[PR-triggered Actions workflow]
  V -->|Manual dispatch| W
  W --> S[Static scanners and source heuristics]
  S --> A[GitHub report artifact]
  A --> V
  S --> G[Release-policy workflow check]
  S --> N[Optional PR / Slack summary]
```

## State and identity

Live OAuth tokens are encrypted using the established JOSE library in an HTTP-only, same-site session cookie. A deployment secret protects sessions and an OAuth state cookie binds the callback to the initiating browser. Live session cookies expire after at most eight hours and use Secure on HTTPS. The browser does not receive the plaintext OAuth token or client secret in API responses.

Repository policies are non-secret JSON files reviewed in GitHub PRs. Reports are Actions artifacts retained for 14 days. Transient in-process caches reduce GitHub API usage but are not required for correctness. Losing a Vercel instance does not lose a live review, policy, or session record.

Demo state is a bounded cookie containing only sample repository choices, policies, and simulated review timestamps. It conveys no live GitHub access. Each request reconstructs the demo from the cookie, without backend memory or external network access. Demo interactions are labeled and reset on sign-out.

## Workflow setup

Connect, settings changes, and disconnect create commits on a `codesentinel/setup` branch and open or update a PR. The default branch remains untouched until a repository administrator merges the PR. Installed workflows reference the trusted reusable workflow and tool source at a pinned commit. Branch protection and required-check rules are configured separately by the repository owner.

## Analysis boundary

The workflow checks out pinned tool source separately from the PR head, installs scanner tools from trusted sources, and runs static analysis. It does not run project code or install project dependencies. Scanner subprocess environments exclude OAuth, Actions runtime, and Slack tokens. Python audits accept only simple pinned requirements and disable pip-based resolution. Notification work runs separately from scans.

Security scoring uses scanner severities. Code quality and documentation scores are static heuristics with a stated sampling scope. Test discovery does not measure coverage or execute tests; performance remains unscored. Missing/failed tools fail analysis. No AI key is required and heuristic results are not presented as model-generated reviews.

## Report access

The dashboard verifies repository access and workflow identity before reading reports. Artifact downloads follow GitHub's signed redirect without forwarding the OAuth authorization header. Compressed and uncompressed sizes are bounded, only `report.json` is read, and report identity and scores are checked. Missing/expired artifacts remain visibly unavailable rather than being replaced by successful sample results.

## Legacy stack

The `backend` directory and Docker Compose stack remain for existing installations. Explicit `SENTINEL_MODE=external` enables the old proxy through `API_URL`; otherwise the native API is used even if a leftover API_URL exists. The legacy stack is optional and is not deployed as part of the Vercel-only project.
