import { PLATFORM_NAME } from '@pd/theme';

export type SignInPageProps = {
  /** The server did not answer `/api/me`: offer a retry instead of sign-in. */
  unreachable: boolean;
  onRetry: () => void;
};

/** The signed-out desk page (D-61, D-66): sign-in only, plus a pointer for players. */
export function SignInPage({ unreachable, onRetry }: SignInPageProps) {
  return (
    <div class="desk">
      <header class="desk-header">
        <div class="desk-header-inner">
          <span class="wordmark">{PLATFORM_NAME}</span>
        </div>
      </header>
      <main class="gate">
        {unreachable ? (
          <section class="gate-main">
            <h1>Can’t reach the server</h1>
            <p class="lead">The server is not reachable. Check the internet connection and try again.</p>
            <button type="button" class="btn btn-primary btn-large" onClick={onRetry}>
              Try again
            </button>
          </section>
        ) : (
          <>
            <section class="gate-main">
              <h1>Sign in to host</h1>
              <p class="lead">Use the GitHub account you accepted your invitation with.</p>
              <a class="btn btn-primary btn-large" href="/auth/github/start">
                Sign in with GitHub
              </a>
              <p class="fine">No invitation yet? Hosting is invite-only for now. Ask an administrator for a link.</p>
            </section>
            <aside class="gate-aside">
              <h2>Here to play?</h2>
              <p>You don’t need an account. Scan the code on the host’s TV with your phone camera.</p>
            </aside>
          </>
        )}
      </main>
    </div>
  );
}
