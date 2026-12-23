import Link from "next/link";
import Icon from "@/components/Icon";
import { serverApi } from "@/lib/server-api";
import type { Config } from "@/lib/types";
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ expired?: string; error?: string }>;
}) {
  const config = await serverApi<Config>("/config", false).catch(() => null);
  const { expired, error } = await searchParams;
  const providerError =
    error === "github_unconfigured"
      ? "GitHub sign-in is not configured for this deployment yet."
      : error === "google_unconfigured"
        ? "Google sign-in is not configured for this deployment yet."
        : null;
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
            Connect your GitHub account to bring your repositories, review
            history, and release standards together.
          </p>
          {expired && (
            <div role="status" className="notice">
              Your session has expired. Sign in to continue.
            </div>
          )}
          {providerError && (
            <div role="alert" className="notice notice-error">
              <strong>{providerError}</strong>
              <p>
                Choose the demo workspace below, or ask the workspace owner to
                add the OAuth credentials in Vercel.
              </p>
            </div>
          )}
          {config ? (
            <>
              <a
                className="button button-dark login-button"
                href="/api/v1/auth/login"
              >
                <Icon name="code" />
                Continue with GitHub
                <Icon name="arrow" size={17} />
              </a>
              <a
                className="button button-google login-button"
                href="/api/v1/auth/google"
              >
                <span className="provider-letter">G</span>
                Continue with Google
                <Icon name="arrow" size={17} />
              </a>
              {config.demo_mode && (
                <a className="demo-login-link" href="/api/v1/auth/demo">
                  Explore the demo first <Icon name="arrow" size={14} />
                </a>
              )}
              <p className="login-fineprint">
                GitHub connects your repositories and Google provides a simple
                account sign-in. CodeSentinel only reviews repositories you
                choose.
              </p>
            </>
          ) : (
            <div className="notice notice-error">
              <strong>Workspace is temporarily unavailable</strong>
              <p>Refresh this page or check the deployment settings.</p>
              <Link href="/login" className="text-link">
                Try again <Icon name="refresh" size={14} />
              </Link>
            </div>
          )}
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
