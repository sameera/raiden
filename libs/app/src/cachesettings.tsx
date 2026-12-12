// The Cache section of Settings (epic #265, story #284, D13). It names the data Raiden saves in
// this browser for the current repository and offers Refresh now. Refresh now runs the same read
// as the background check, so only a complete answer replaces the copy. It sends no write to
// GitHub and nothing to Raiden's backend.
import type { VNode } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { GitHubGateway } from "./gateway.ts";
import type { Repo } from "./repo.tsx";
import { refreshPeople, usePeopleStore } from "./peoplecopy.ts";
import type { BacklogCause } from "./backlogload.ts";

export const REFRESH_FAILURE: Record<BacklogCause, string> = {
    "signed-out": "Your sign-in has ended. Sign in again, then try again.",
    "cannot-read": "GitHub refused the read. The saved people and teams stay in use.",
    "rate-limit": "GitHub's rate limit stopped the read. The saved people and teams stay in use.",
    other: "GitHub did not answer. The saved people and teams stay in use.",
};

export function CacheSettings({ gateway, login, repo }: { gateway: GitHubGateway | undefined; login: string; repo: Repo | undefined }): VNode | null {
    const store = usePeopleStore();
    const [busy, setBusy] = useState<boolean>(false);
    const [note, setNote] = useState<{ kind: "ok" | "failed"; text: string } | null>(null);
    const mounted = useRef<boolean>(true);
    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
        };
    }, []);
    // A note belongs to the repository it was written for.
    useEffect(() => setNote(null), [repo?.owner, repo?.name, repo?.url]);
    if (!store) {
        return null;
    }
    const refresh = (): void => {
        if (busy || !repo || !gateway) {
            return;
        }
        setBusy(true);
        setNote(null);
        void refreshPeople({ store, gateway }, login, repo).then((got) => {
            if (!mounted.current) {
                return;
            }
            setBusy(false);
            setNote(
                got.ok
                    ? { kind: "ok", text: "Refreshed the saved people and teams." }
                    : { kind: "failed", text: `Could not refresh. ${REFRESH_FAILURE[got.cause]}` },
            );
        });
    };
    return (
        <section class="rd-settings-cache" aria-labelledby="rd-settings-cache-title">
            <h2 class="rd-text-small" id="rd-settings-cache-title">Cache</h2>
            <p>
                {repo
                    ? `Raiden saves some GitHub data in this browser for the current repository, ${repo.owner}/${repo.name}. It is saved in this browser only.`
                    : "Raiden saves some GitHub data in this browser for the current repository. Pick a repository first."}
            </p>
            <button type="button" class="rd-btn rd-btn--sm" disabled={busy || !repo || !gateway} onClick={refresh}>
                {busy ? "Refreshing…" : "Refresh now"}
            </button>
            {note && (
                <p role={note.kind === "failed" ? "alert" : "status"} class="rd-text-small">
                    {note.text}
                </p>
            )}
        </section>
    );
}
