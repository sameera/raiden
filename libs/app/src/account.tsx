import type { VNode } from "preact";
import type { SignInController, SignInState } from "./signin.ts";

// `showUser` is false where the banner's avatar names the account instead (D1). Where it is true
// there is no banner, so the sidebar also holds Sign out, but only when the host supplies a
// sign-out step (D5): the extension supplies none and shows the username alone.
export function Account({
    signIn,
    state,
    showUser = true,
}: {
    signIn: SignInController;
    state: SignInState;
    showUser?: boolean;
}): VNode {
    return (
        <div class="rd-nav__account">
            {state.login ? (
                showUser ? (
                    <>
                        <span class="rd-nav__user">{state.login}</span>
                        {signIn.signOut && (
                            <button type="button" class="rd-btn rd-btn--ghost rd-btn--sm" disabled={state.busy} onClick={() => signIn.signOut?.()}>
                                Sign out
                            </button>
                        )}
                    </>
                ) : null
            ) : state.status === "checking" ? (
                <p role="status">Checking sign-in…</p>
            ) : state.status === "unavailable" ? (
                <>
                    <p role="alert">Could not check your GitHub sign-in</p>
                    <button type="button" class="rd-btn rd-btn--primary" onClick={signIn.check}>Retry</button>
                </>
            ) : (
                <button type="button" class="rd-btn rd-btn--primary" disabled={state.busy} onClick={() => signIn.start()}>
                    Sign in with GitHub
                </button>
            )}
            {!state.login && state.status === "ready" && state.signedOut && (
                <p class="rd-nav__warning" role="status">
                    This browser may still be signed in to GitHub, so the next sign-in could use that account.{" "}
                    <a href="https://github.com/logout" target="_blank" rel="noopener noreferrer">
                        Sign out of GitHub
                    </a>
                </p>
            )}
            {state.notice && !state.login && state.status === "ready" && (
                <p class="rd-nav__notice" role="alert">
                    Sign-in did not finish
                </p>
            )}
        </div>
    );
}
