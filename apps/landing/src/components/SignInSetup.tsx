// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for the additional term under section 7(b).
import { useEffect, useRef, useState, type ReactNode } from "react";

type Mode = "app" | "standalone";
type Step = "choose" | "access" | "stop" | "provider" | "release" | "check";

const examples = {
  app: {
    name: "Mossbell Feedback",
    url: "https://mossbell.example/feedback",
    issuer: "https://id.mossbell.example",
    client: "mossbell-feedback-web",
    viewer: "Rowan Vale",
  },
  standalone: {
    name: "Reading Room Feedback",
    url: "https://reading-room.example/ideas",
    issuer: "https://login.reading-room.example",
    client: "reading-room-feedback-web",
    viewer: "Jamie Lin",
  },
};

export function SignInSetup() {
  const [mode, setMode] = useState<Mode>("app");
  const [step, setStep] = useState<Step>("choose");
  const main = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const previousStep = useRef(step);
  const example = examples[mode];
  const app = mode === "app";

  useEffect(() => {
    if (previousStep.current === step) return;
    previousStep.current = step;
    main.current?.scrollTo(0, 0);
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
    if (heading.current) document.title = `${heading.current.textContent} | Cher Ami`;
  }, [step]);

  const button = (label: string, to: Step, primary = false) => (
    <button type="button" className="setup-button" data-primary={primary || undefined} onClick={() => setStep(to)}>
      {label}
    </button>
  );
  const back = (to: Step) => button("Back", to);
  let title: string;
  let content: ReactNode;
  let actions: ReactNode;

  switch (step) {
    case "choose":
      title = "Choose how people sign in";
      content = (
        <>
          <p className="setup-lead">Set up sign-in for a new feedback board. Start with who should have access.</p>
          <fieldset className="setup-mode">
            <legend>Board type</legend>
            <div className="setup-rows">
              <label htmlFor="setup-app" aria-labelledby="setup-app-label">
                <input
                  id="setup-app"
                  type="radio"
                  name="board-mode"
                  checked={app}
                  aria-describedby="setup-app-description"
                  onChange={() => setMode("app")}
                />
                <span>
                  <b id="setup-app-label">Connect an app</b>
                  <small id="setup-app-description">
                    Use the sign-in provider approved by your app owner. People must also have access to the app.
                  </small>
                </span>
              </label>
              <label htmlFor="setup-standalone" aria-labelledby="setup-standalone-label">
                <input
                  id="setup-standalone"
                  type="radio"
                  name="board-mode"
                  checked={!app}
                  aria-describedby="setup-standalone-description"
                  onChange={() => setMode("standalone")}
                />
                <span>
                  <b id="setup-standalone-label">Standalone board</b>
                  <small id="setup-standalone-description">
                    Choose your own provider and approve the accounts that can use the board.
                  </small>
                </span>
              </label>
            </div>
          </fieldset>
        </>
      );
      actions = button("Continue", "access", true);
      break;
    case "access":
      title = app ? "Keep Mossbell’s access rules" : "Decide who can use the board";
      content = app ? (
        <>
          <p className="setup-lead">
            Mossbell is a fictional notes app. For Mossbell Feedback, use a sign-in provider approved by the Mossbell
            app owner. People must also have access to Mossbell.
          </p>
          <section>
            <h2>Confirm with the app owner</h2>
            <p className="setup-small">
              The app owner must approve this board’s own client. The provider must support OpenID Connect and be able
              to enforce the same access rules for this board. Having an account with the provider isn’t enough.
            </p>
          </section>
        </>
      ) : (
        <>
          <p className="setup-lead">
            Choose a provider that supports OpenID Connect. Only accounts you approve can access the board.
          </p>
          <section>
            <h2>Board access and admin access are separate</h2>
            <p className="setup-small">
              Approve the accounts that should use Reading Room Feedback. Grant admin access separately. Signing in with
              the provider doesn’t grant board or admin access on its own.
            </p>
          </section>
        </>
      );
      actions = (
        <>
          {app ? (
            <>
              {button("App owner confirmed", "provider", true)}
              {button("Access rules not confirmed", "stop")}
            </>
          ) : (
            button("Review provider setup", "provider", true)
          )}
          {back("choose")}
        </>
      );
      break;
    case "stop":
      title = "Stop before setting up sign-in";
      content = (
        <>
          <p className="setup-lead">
            Don’t enable sign-in for Mossbell Feedback until the app owner confirms that the provider can enforce
            Mossbell’s access rules for this board.
          </p>
          <p className="setup-small">
            Ask the app owner to confirm the provider, the board’s client, and who should be allowed in. No settings
            have changed.
          </p>
        </>
      );
      actions = button("Back to access rules", "access", true);
      break;
    case "provider":
      title = "Register the board with your provider";
      content = (
        <>
          <p className="setup-lead">
            Register a client just for this board. Give your provider admin the full callback URL below to use as the
            redirect URL.
          </p>
          <dl className="setup-rows setup-pairs">
            <div>
              <dt>Board callback URL</dt>
              <dd>
                <code>{example.url}/api/auth/callback</code>
              </dd>
            </div>
            <div>
              <dt>Public issuer URL</dt>
              <dd>
                <code>{example.issuer}</code>
              </dd>
            </div>
            <div>
              <dt>Client ID</dt>
              <dd>
                <code>{example.client}</code>
              </dd>
            </div>
          </dl>
          <p className="setup-small">
            Set the issuer and client ID on the board server. If your provider issues a client secret, keep it only in
            the board’s protected server settings.
          </p>
        </>
      );
      actions = (
        <>
          {button("Continue to release", "release", true)}
          {back("access")}
        </>
      );
      break;
    case "release":
      title = "Release the board normally";
      content = (
        <>
          <p className="setup-lead">
            Once {example.name} is configured on its server, use your usual release process. This guide doesn’t register
            the client, save settings, or release the board.
          </p>
          <p className="setup-small">
            {app
              ? "Before checking, choose an account that should have access under Mossbell’s rules."
              : "Before checking, make sure the board owner approved the account you plan to use."}
          </p>
        </>
      );
      actions = (
        <>
          {button("I’ve released the board", "check", true)}
          {back("provider")}
        </>
      );
      break;
    case "check":
      title = "Check who can sign in";
      content = (
        <>
          <p className="setup-lead">
            Open the board and sign in as you normally would. Make sure the board opens under the account you expected.
          </p>
          <dl className="setup-rows setup-pairs">
            <div>
              <dt>Expected board</dt>
              <dd>
                {example.name}
                <br />
                <code>{example.url}</code>
              </dd>
            </div>
            <div>
              <dt>Expected account</dt>
              <dd>{example.viewer}</dd>
            </div>
          </dl>
          <p className="setup-small">
            These are example values. Open your own board’s address to check. A reachable provider or a registered
            client doesn’t prove that sign-in works.
          </p>
        </>
      );
      actions = back("release");
      break;
  }

  return (
    <div className="setup-shell">
      <header className="setup-mast">
        <div>
          <strong>Cher Ami</strong>
          <span>{step === "choose" ? "Board setup" : example.name}</span>
        </div>
      </header>
      {/* The pane can scroll on short screens, even on steps without focusable content. */}
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <main className="setup-view" aria-labelledby="setup-title" tabIndex={0} ref={main}>
        <h1 id="setup-title" tabIndex={-1} ref={heading}>
          {title}
        </h1>
        {content}
        <noscript>
          <p>
            <a href="/docs/guides/openid-connect/">Read the sign-in guide</a> for setup without JavaScript.
          </p>
        </noscript>
      </main>
      <footer className="setup-dock">
        <div className="setup-actions">{actions}</div>
      </footer>
    </div>
  );
}
