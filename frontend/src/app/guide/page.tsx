import Link from "next/link";
import Icon from "@/components/Icon";
import { agents } from "@/lib/types";
export default function GuidePage() {
  return (
    <main className="main-wrapper">
      <header className="page-header">
        <div>
          <div className="eyebrow">A LITTLE CONTEXT GOES A LONG WAY</div>
          <h1>Meet your pull request co-pilot.</h1>
          <p>
            CodeSentinel helps you understand what changed, what might go wrong,
            and what to improve.
          </p>
        </div>
        <Link href="/repositories" className="button button-primary">
          Connect a repository
          <Icon name="arrow" size={16} />
        </Link>
      </header>
      <div className="notice">
        <Icon name="shield" size={19} />
        <span>
          <strong>What does this tool do?</strong> It combines security scans
          and AI assisted analysis into one pull request report, then checks
          that report against the standards you choose. Developers review the
          recommendations and decide what to merge.
        </span>
      </div>
      <section className="guide-grid">
        {[
          [
            "01",
            "Connect your code",
            "Sign in with GitHub and connect a repository. CodeSentinel registers a webhook so new and updated pull requests can start reviews automatically.",
            "/repositories",
            "Choose repositories",
          ],
          [
            "02",
            "Understand the review",
            "Security scanners look for vulnerabilities and secrets. Other agents review code quality, tests, and documentation. Every finding includes context and a recommended next step.",
            "/reviews",
            "Explore reviews",
          ],
          [
            "03",
            "Set your release standards",
            "Choose which agents run and the minimum acceptable scores in repository settings. Failed analysis or low scores block the release check.",
            "/repositories",
            "Set your standards",
          ],
        ].map(([number, title, text, href, cta]) => (
          <article className="panel guide-card" key={number}>
            <span className="step-number">{number}</span>
            <h2>{title}</h2>
            <p>{text}</p>
            <Link href={href} className="text-link">
              {cta}
              <Icon name="arrow" size={14} />
            </Link>
          </article>
        ))}
      </section>
      <section className="panel guide-section">
        <h2>A review has five parts</h2>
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
      </section>
      <section className="panel guide-section">
        <h2>What do the scores mean?</h2>
        <p>
          Scores range from 0 to 100. The security score starts at 100 and
          deducts 25 points per critical finding, 15 per high finding, and 5 per
          medium finding. Architecture, performance, and documentation scores
          come from AI analysis. The overall score is the average of available
          category scores.
        </p>
        <p>
          Default release thresholds are <strong>70 for security</strong> and{" "}
          <strong>60 overall</strong>. You can change them for each repository.
          A passing review is useful evidence; it does not guarantee your code
          is safe. AI recommendations should always be checked by a developer.
        </p>
      </section>
      <section className="panel guide-section">
        <h2>From demo to a real workspace</h2>
        <p>
          The demo uses sample reports and simulated review agents. It does not
          clone repositories, run scanners, create GitHub webhooks, send Slack
          alerts, or deploy anything. Its data resets when the backend restarts.
        </p>
        <ul>
          <li>
            Start the full stack with <code>docker compose up --build</code>{" "}
            using the root environment file.
          </li>
          <li>
            Set <code>DEMO_MODE=false</code>, configure GitHub OAuth and a
            GitHub service token, and provide a webhook URL GitHub can reach.
          </li>
          <li>
            Set an OpenAI compatible API key to enable real AI analysis. The
            placeholder key returns labeled sample AI findings.
          </li>
          <li>
            Connect a repository from the Repositories page, then open a pull
            request or choose New review.
          </li>
        </ul>
        <p>
          Deployment triggers and rollback are simulated in this version. The
          release gate evaluates your policy; an external deployment pipeline
          still needs to be integrated. Email notifications are not implemented.
        </p>
      </section>
      <section className="panel guide-section">
        <h2>Questions you might have</h2>
        <details>
          <summary>Will CodeSentinel change my source code?</summary>
          <p>
            No. It reads the pull request and recommends changes. Suggested
            fixes are shown in the report for you to review and apply.
          </p>
        </details>
        <details>
          <summary>Why is a review waiting?</summary>
          <p>
            Reviews wait while the enabled agents process their tasks. Open
            System health to check whether all workers are online. An offline
            worker needs to be restarted.
          </p>
        </details>
        <details>
          <summary>Can I review an existing pull request?</summary>
          <p>
            Yes. Choose New review and enter the repository and pull request
            number, or paste a GitHub pull request URL. A connected webhook is
            not required for a manual review.
          </p>
        </details>
        <details>
          <summary>What if a scanner or AI request fails?</summary>
          <p>
            The affected analysis fails and prevents the release check from
            passing. Fix the underlying configuration or connectivity problem,
            then start a new review.
          </p>
        </details>
      </section>
    </main>
  );
}
