# Deploy without a separate backend

## Vercel settings

Import `PurposeKnight/CodeSentinel` and choose **Import single project** beside **frontend ? Next.js**.

| Setting | Value |
| --- | --- |
| Root Directory | `frontend` |
| Preset | Next.js |
| Install command | `npm ci` |
| Build command | `npm run build` |
| Output directory | Next.js default |

The application works immediately in demo mode with no environment variables. Authentication, repository controls, sample reports, and simulated review progress run in Next.js route handlers. Demo state travels in the browser's HTTP-only cookie, so no process memory or database is required across serverless instances.

Do not deploy the `backend` service or configure `API_URL` for the default deployment. Do not use the local `npm run demo` command as Vercel's build/start command.

## Live GitHub configuration

Create a GitHub OAuth application. For the current production domain, use:

```text
Homepage: https://code-sentinel-one.vercel.app
Callback: https://code-sentinel-one.vercel.app/api/v1/auth/callback
```

If you want Google sign-in as well, create a Google OAuth web application and
register this callback:

```text
https://code-sentinel-one.vercel.app/api/v1/auth/google/callback
```

Add these server-side Vercel environment variables:

```dotenv
GITHUB_CLIENT_ID=your-oauth-client-id
GITHUB_CLIENT_SECRET=your-oauth-client-secret
GOOGLE_CLIENT_ID=your-google-client-id
GOOGLE_CLIENT_SECRET=your-google-client-secret
SESSION_SECRET=at-least-32-random-characters
SITE_URL=https://code-sentinel-one.vercel.app
```

Generate the session secret with:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Redeploy. No API server, database, message queue, GitHub webhook endpoint, or paid AI key is needed. The native mode ignores a leftover `API_URL` unless you explicitly select `SENTINEL_MODE=external`.

Keep the production URL stable. Preview deployments should have their own OAuth application/backend-free configuration or stay in demo mode; a preview URL must match the registered OAuth callback if used for sign-in.

## Connect repositories

1. Sign in with GitHub.
2. Choose Connect on a repository you administer.
3. Open the setup PR and merge it.
4. Refresh the repository list. Automatic PR reviews and manual dispatch are now enabled.
5. Inspect workflow progress in GitHub Actions and reports in the dashboard.

The application creates a setup branch and PR; it does not push policy changes directly to your default branch. Settings and disconnection work the same way. Setup changes take effect after merging their PR. For required enforcement, configure the workflow as a required branch-protection check separately.

OAuth requires `repo`, `workflow`, and `read:user` scopes for private reports, workflow installation, and profile access. Sessions are encrypted, HTTP-only, Secure on HTTPS, scoped to the application, and expire after at most eight hours. Sign out clears the browser session; rotating SESSION_SECRET invalidates existing sessions.

## Reports and notifications

Scanner jobs run on GitHub's ephemeral runners and upload `codesentinel-report` artifacts. The frontend reads them with the signed-in user's GitHub access. Reports expire after 14 days; export JSON if needed. The UI leaves unavailable scores unscored instead of inventing results.

Optional Slack summaries require the repository Actions secret `CODESENTINEL_SLACK_WEBHOOK`. Secret values never go in policy files. Fork workflows may require maintainer approval, and fork restrictions can prevent comment/notification writes. Scanning does not execute PR code, install project dependencies, or pass OAuth/notification secrets to scanner subprocesses.

## Cost boundaries

Standard GitHub-hosted runners in public repositories are free. Private runner usage and artifact storage have plan allowances; larger runners are billed. Vercel has its own plan/usage limits. Review both services' limits before scanning many repositories. No separate backend hosting subscription is required by this architecture.

## Verify

- `/api/v1/config` returns `hosting_mode: "github-actions"`.
- With no credentials, demo login and all sample interactions work.
- After configuration, GitHub sign-in returns to the dashboard.
- A merged setup PR registers the review workflow.
- Starting a review queues a GitHub run; completed runs show report scores/findings.

## References

- [Vercel environment variables](https://vercel.com/docs/environment-variables)
- [GitHub Actions usage and billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)
- [GitHub Actions artifacts](https://docs.github.com/en/rest/actions/artifacts)
