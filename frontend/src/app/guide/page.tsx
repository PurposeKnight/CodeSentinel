import Link from "next/link";
import Icon from "@/components/Icon";
import { agents, type Config } from "@/lib/types";
import { serverApi } from "@/lib/server-api";
export default async function GuidePage() {
  const config = await serverApi<Config>("/config", false);
  return (
    <main className="main-wrapper">
      <header className="page-header">
        <div>
          <div className="eyebrow">A CLEARER WAY TO SHIP</div>
          <h1>How CodeSentinel works.</h1>
          <p>
            CodeSentinel checks each pull request for security risks, code
            quality issues, missing tests, and documentation gaps before you
            merge. It gives your team one report and a clear release decision.
          </p>
        </div>
        <Link href="/repositories" className="button button-primary">
          Choose a repository
          <Icon name="arrow" size={16} />
        </Link>
      </header>
      <div className="notice">
        <Icon name="shield" size={19} />
        <span>
          <strong>New here?</strong> Start by signing in, choose a repository,
          and merge the one-time setup pull request. After that, every new or
          updated pull request is reviewed automatically by GitHub Actions.
        </span>
      </div>
      <section className="guide-grid">
        {[
          [
            "01",
            "Sign in with GitHub",
            "Authorize repository and workflow access. CodeSentinel keeps the OAuth token in an encrypted HTTP-only session cookie, without a session database.",
            "/api/v1/auth/login",
            "Connect GitHub",
          ],
          [
            "02",
            "Merge the setup PR",
            "Connect opens a pull request containing a pinned Actions workflow and a non-secret policy. Review and merge it once to enable scans.",
            "/repositories",
            "Set up a repository",
          ],
          [
            "03",
            "Review a pull request",
            "New and updated PRs start the workflow automatically. You can also choose New review for an existing PR. Reports appear here after GitHub uploads the artifact.",
            "/reviews",
            "View review history",
          ],
        ].map(([number, title, text, href, cta]) => (
          <article className="panel guide-card" key={number}>
            <span className="step-number">{number}</span>
            <h2>{title}</h2>
            <p>{text}</p>
            {href.startsWith("/api/") ? (
              <a className="text-link" href={href}>
                {cta}
                <Icon name="arrow" size={14} />
              </a>
            ) : (
              <Link href={href} className="text-link">
                {cta}
                <Icon name="arrow" size={14} />
              </Link>
            )}
          </article>
        ))}
      </section>
      <section className="panel guide-section">
        <h2>What each review checks</h2>
        <div className="agent-grid">
          {agents.map((agent, index) => (
            <article className="agent-explainer" key={agent.key}>
              <span className="feature-icon">
                <Icon
                  name={["shield", "code", "check", "book", "branch"][index]}
                  size={19}
                />
              </span>
              <div>
                <h3>{agent.name}</h3>
                <p>{agent.description}</p>
              </div>
            </article>
          ))}
        </div>
        <p>
          Security uses Bandit, Gitleaks, Semgrep, Trivy, and applicable pinned
          Python dependency audits. Code and documentation scores use
          transparent static heuristics. Tests are discovered but never
          executed. Performance is not benchmarked, so it is left unscored. No
          paid AI service is required.
        </p>
      </section>
      <section className="panel guide-section">
        <h2>One-time setup for the workspace owner</h2>
        <p>
          {config.github_ready
            ? "GitHub sign-in is configured. You can connect real repositories."
            : "You are using the demo because GitHub sign-in has not been configured yet. The application itself is already running."}
        </p>
        <ol>
          <li>
            Create a GitHub OAuth application in GitHub Settings ? Developer
            settings ? OAuth Apps.
          </li>
          <li>
            Use your dashboard URL as the homepage and this exact authorization
            callback URL: <code>{config.callback_url}</code>
          </li>
          <li>
            In Vercel environment variables, set <code>GITHUB_CLIENT_ID</code>,{" "}
            <code>GITHUB_CLIENT_SECRET</code>, and a random{" "}
            <code>SESSION_SECRET</code> of at least 32 characters.
          </li>
          <li>
            Set <code>SITE_URL</code> to your stable dashboard URL, then
            redeploy. Remove an old <code>API_URL</code> setting; it is not
            required.
          </li>
        </ol>
        <p>
          Never put these secrets in source files or repository policy files.
          GitHub tokens stay server-side and are not passed to scanner
          subprocesses.
        </p>
      </section>
      <section className="panel guide-section">
        <h2>Policies and reports</h2>
        <p>
          Change the enabled checks and minimum scores in repository settings.
          Live policy changes open a pull request; merge it to apply the new
          policy. The default security threshold is 70 and overall threshold is
          60. Failed analysis fails the review instead of producing a clean
          report.
        </p>
        <p>
          GitHub Actions stores reports for 14 days under the repository?s
          access controls. Export a report if you need a longer-lived copy.
          Standard runners in public repositories are free; private repository
          compute and artifact storage have GitHub plan allowances. Set the
          workflow as a required check in branch protection if it should prevent
          merging.
        </p>
        <p>
          For optional Slack notifications, add{" "}
          <code>CODESENTINEL_SLACK_WEBHOOK</code> as a repository Actions
          secret. GitHub may require a maintainer to approve workflows from
          forks, and fork permissions can prevent posting a PR comment. The
          report artifact remains the source of truth.
        </p>
      </section>
      <section className="panel guide-section">
        <h2>Questions you might have</h2>
        <details>
          <summary>Is the demo a real scan?</summary>
          <p>
            No. The demo uses labeled sample findings and browser-cookie state.
            It runs without network calls to GitHub or a backend. Sign out to
            reset it.
          </p>
        </details>
        <details>
          <summary>Does this execute pull request code?</summary>
          <p>
            No. The workflow performs static analysis and does not install
            project dependencies or run project tests. Scanner tools are
            installed separately from trusted sources.
          </p>
        </details>
        <details>
          <summary>Why is a review queued?</summary>
          <p>
            GitHub may be waiting for an available runner or maintainer
            approval. Open the repository?s Actions tab for the current queue
            status and logs.
          </p>
        </details>
        <details>
          <summary>Can this deploy my application?</summary>
          <p>
            No. The release gate is an Actions check against your review policy.
            Application deployment remains a separate CI/CD step.
          </p>
        </details>
        <details>
          <summary>How do I disconnect?</summary>
          <p>
            Choose Disconnect on the repository card and merge the resulting
            pull request. It removes the workflow and policy. Existing Actions
            reports remain available until their artifacts expire.
          </p>
        </details>
      </section>
    </main>
  );
}
