# CodeSentinel dashboard

A self-contained Next.js application for GitHub-backed PR reviews. The default mode uses native route handlers and GitHub Actions; no separately hosted backend is required.

```bash
npm ci
npm run dev
npm run lint
npm run typecheck
npm run format:check
npm run test:unit
npm run build
npm run test:e2e
```

Use `npm.cmd` in Windows PowerShell if script execution policy blocks npm.ps1. Demo mode works without environment variables. Local browser tests run a frontend-only production server on port 3100.

For live repositories, configure server-side `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `SESSION_SECRET`, and `SITE_URL`. Add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` if Google sign-in is desired. See the [Vercel deployment guide](../docs/deploy-vercel.md). No API_URL or paid AI key is needed. The legacy API proxy is used only with explicit SENTINEL_MODE=external.
