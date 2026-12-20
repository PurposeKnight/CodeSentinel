# CodeSentinel dashboard

Next.js application for onboarding, review history, manual review creation, agent findings, repository policies, and service diagnostics.

For the complete demo setup, use the [root README](../README.md). From the repository root, `npm run demo` starts the frontend and a disposable FastAPI demo backend.

## Frontend commands

```bash
npm ci
npm run dev
npm run lint
npm run typecheck
npm run format:check
npm run build
npm run test:e2e
```

Use `npm.cmd` in Windows PowerShell if the shell blocks npm.ps1.

`API_URL` is server-only and defaults to `http://127.0.0.1:8000`. Page loaders and the `/api/v1` proxy use it at runtime. Browser code uses relative API paths, so credentials stay on the dashboard origin. No `NEXT_PUBLIC_API_URL` build setting is required.

Browser tests start both demo services, use installed Chrome by default, and write screenshots/traces to `test-results`. Use `PLAYWRIGHT_CHANNEL=chromium` after installing Playwright Chromium to run with the bundled browser.
