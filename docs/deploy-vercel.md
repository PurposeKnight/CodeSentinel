# Deploy the dashboard on Vercel

The current deployment layout has two parts: the Next.js dashboard on Vercel and
the existing FastAPI / worker stack on a server that runs Docker Compose.
Vercel's Services detection may show both `frontend` and `backend`; importing
both does not provision PostgreSQL, Redis, RabbitMQ, or the six queue workers.

## 1. Import the frontend

On Vercel's repository import screen, choose **Import single project** beside
**frontend — Next.js**. This selects the frontend subdirectory automatically.

If entering settings manually:

| Setting | Value |
| --- | --- |
| Git repository | `PurposeKnight/CodeSentinel` |
| Root Directory | `frontend` |
| Framework / Application Preset | Next.js |
| Install Command | `npm ci` |
| Build Command | `npm run build` |
| Output Directory | Leave at the Next.js default |

Do not use the repository-root `npm run demo` launcher as a Vercel build or start
command. The demo launcher starts two persistent local servers and is for local
development. Vercel handles the frontend runtime automatically.

The frontend can build before a backend is available, but login and review
features will show a backend connection error until the next step is complete.

## 2. Host the API and workers

Use the repository's Docker Compose stack on a Docker-capable server. It contains:

- FastAPI API;
- planner, security, code review, testing, documentation, and deployment workers;
- PostgreSQL, Redis, and RabbitMQ.

Copy `.env.example` to `.env` on that server and configure the database/broker
passwords and integration credentials. Keep `DEMO_MODE=false` for real reviews.
Expose the API through a public HTTPS hostname, for example
`https://api.your-domain.example`. A reverse proxy should forward its requests to
the API's port 8000. Keep database and broker ports private.

Start the services with `docker compose up -d --build`. Check
`https://YOUR-BACKEND-HOST/health/ready`; it must return HTTP 200. Detailed health
should also show all six workers online before starting a review.

An ordinary frontend deployment does not run these containers. Vercel also offers
a Daemons beta for continuous container workers and Services for multiple apps;
using those would require additional deployment configuration and externally
provisioned databases/brokers. The current repo does not configure that layout.

## 3. Connect the frontend to the backend

In Vercel **Settings → Environment Variables**, set:

```dotenv
API_URL=https://YOUR-BACKEND-HOST
```

This is the backend origin, without `/api` or `/api/v1`. It must be reachable
from Vercel, not `localhost`, `127.0.0.1`, or the Docker service name `api`.
It is a server-side variable; `NEXT_PUBLIC_API_URL` is unnecessary. Add it to
Production and any Preview environment that should use that backend, then redeploy.

The frontend's `/api/v1` proxy forwards requests and authentication cookies. The
backend does not need a cookie Domain attribute pointing at its own hostname.

## 4. Configure GitHub OAuth on the backend

After Vercel assigns the production dashboard URL, set these **on the backend**:

```dotenv
APP_ENV=production
APP_DEBUG=false
DEMO_MODE=false
FRONTEND_URL=https://YOUR-DASHBOARD.vercel.app
SESSION_COOKIE_SECURE=true
GITHUB_REDIRECT_URI=https://YOUR-DASHBOARD.vercel.app/api/v1/auth/callback
GITHUB_CLIENT_ID=YOUR-OAUTH-APP-CLIENT-ID
GITHUB_CLIENT_SECRET=YOUR-OAUTH-APP-CLIENT-SECRET
GITHUB_TOKEN=YOUR-WORKER-SERVICE-TOKEN
GITHUB_WEBHOOK_SECRET=YOUR-RANDOM-WEBHOOK-SECRET
OPENAI_API_KEY=YOUR-AI-API-KEY
OPENAI_MODEL=YOUR-PROVIDER-MODEL
```

Register the exact same callback URL in the GitHub OAuth application. Restart the
backend services after changing their environment. GitHub webhooks use the
dashboard origin and pass through the API proxy. Use a stable production domain;
changing Preview domains need their own callback and backend configuration.

Keep GitHub, AI, database, and broker secrets on the backend. The dashboard only
needs `API_URL`.

## 5. Verify the deployed application

1. Open `https://YOUR-DASHBOARD.vercel.app/api/v1/config`. It should return backend
   configuration JSON, not a 502 error.
2. Sign in with GitHub and confirm the callback returns to the dashboard.
3. Open System health and confirm services and workers are online.
4. Connect a repository, save its policy, and start a review of an existing PR.
5. Check its report and GitHub review notification.

Deployment and rollback actions remain simulated in this version. Deploying the
dashboard to Vercel does not turn those into a real application deployment pipeline.

## References

- [Vercel monorepo setup](https://vercel.com/docs/monorepos)
- [Vercel environment variables](https://vercel.com/docs/environment-variables)
- [Vercel background worker options](https://vercel.com/docs/background-workers)
