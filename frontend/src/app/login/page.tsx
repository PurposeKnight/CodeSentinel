import Link from "next/link";
import Icon from "@/components/Icon";
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ expired?: string }>;
}) {
  const { expired } = await searchParams;
  return (
    <main className="login-page">
      <div className="login-brand brand">
        <span className="brand-mark">
          <Icon name="shield" size={24} />
        </span>
        CodeSentinel<span className="brand-dot">.</span>
      </div>
      <div className="login-layout">
        <section className="login-story">
          <span className="eyebrow">
            <span className="little-line" />
            YOUR PULL REQUEST CO-PILOT
          </span>
          <h1>
            Good code.
            <br />
            Fewer surprises.
            <br />
            <em>Better releases.</em>
          </h1>
          <p>
            Catch security risks, understand code quality, and know what needs
            fixing before a pull request is ready to ship.
          </p>
          <div className="login-features">
            {[
              [
                "shield",
                "Catch what matters",
                "Security scanners surface risks and recommended next steps.",
              ],
              [
                "review",
                "See the whole picture",
                "Code, tests, and documentation in one clear report.",
              ],
              [
                "branch",
                "Make an informed release",
                "Set your standards. See exactly why a review passes or fails.",
              ],
            ].map(([icon, title, text]) => (
              <div key={title}>
                <span className="feature-icon">
                  <Icon name={icon} />
                </span>
                <div>
                  <strong>{title}</strong>
                  <p>{text}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="login-proof">
            <span className="mono">01 CONNECT</span>
            <Icon name="arrow" size={15} />
            <span className="mono">02 REVIEW</span>
            <Icon name="arrow" size={15} />
            <span className="mono">03 IMPROVE</span>
          </div>
          <Link className="login-tour-link" href="/guide">
            See exactly how a review works <Icon name="arrow" size={15} />
          </Link>
        </section>
        <section className="login-card">
          <span className="large-mark">
            <Icon name="shield" size={30} />
          </span>
          <span className="eyebrow">LET&apos;S GET YOU SET UP</span>
          <h2>
            Your next great release
            <br />
            starts here.
          </h2>
          <p>
            Explore the review workflow, learn what each check does, and connect
            a repository whenever you are ready.
          </p>
          {expired && (
            <div role="status" className="notice">
              Your session has expired. Sign in to continue.
            </div>
          )}
          <a
            className="button button-dark login-button"
            href="/api/v1/auth/demo"
          >
            <Icon name="shield" />
            Start with a fresh workspace
            <Icon name="arrow" size={17} />
          </a>
          <p className="login-fineprint">
            No account or setup is needed. You can explore the full product flow
            with private browser demo data, then connect a repository when you
            are ready.
          </p>
          <div className="login-card-footer">
            <Icon name="check" size={16} />
            <span>You choose which repositories to connect.</span>
          </div>
        </section>
      </div>
      <footer className="login-footer">
        <span>Built for developers who care about what they ship.</span>
        <a
          href="https://github.com/PurposeKnight/CodeSentinel"
          target="_blank"
          rel="noreferrer"
        >
          Open source on GitHub <Icon name="external" size={13} />
        </a>
      </footer>
    </main>
  );
}
