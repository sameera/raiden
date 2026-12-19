// The All Projects view on Grooming (D2). This story loads the data (story #339); the bands and the
// backlog columns come with the next stories. The view shows once every repository has answered,
// with a "loaded N of M" count until then, and it saves no copy (D10).
import type { VNode } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { GitHubGateway } from "./gateway.ts";
import type { Repo } from "./repo.tsx";
import { Eyebrow } from "./eyebrow.tsx";
import { defaultReads, findRepositories, loadRepositories, NOTHING_LOADED, type Loaded, type Origin, type Reads } from "./allprojectsload.ts";

export const NO_SPRINTS_MESSAGE: string = "No repository has sprints in Raiden yet. Open a repository that has sprints in Grooming first.";

export type AllState =
    | { status: "waiting" }
    | { status: "failed" }
    | { status: "empty" }
    | { status: "loading"; loaded: number; total: number }
    | { status: "ready"; origins: Origin[]; failed: Repo[]; retrying: boolean };

interface AllControl {
    state: AllState;
    // Reloads the whole view after a failed discovery.
    retryAll: () => void;
    // Reloads only the repositories that failed.
    retryFailed: () => void;
}

// Waits for the complete reachable list, finds the repositories with sprint records, then loads
// them. An answer for an earlier person or list never shows (D4, D10).
export function useAllProjectsLoad(gateway: GitHubGateway | undefined, login: string | undefined, reachable: Repo[], complete: boolean, reads: Reads = defaultReads): AllControl {
    const [state, setState] = useState<AllState>({ status: "waiting" });
    const [attempt, setAttempt] = useState<number>(0);
    const loaded = useRef<Loaded>(NOTHING_LOADED);
    const run = useRef<number>(0);
    const listKey: string = JSON.stringify(reachable.map((r) => `${r.owner}/${r.name}`));
    useEffect(() => {
        const mine: number = ++run.current;
        loaded.current = NOTHING_LOADED;
        if (!gateway || !login || !complete) {
            setState({ status: "waiting" });
            return;
        }
        setState({ status: "waiting" });
        void (async () => {
            const found = await findRepositories(gateway, reachable);
            if (run.current !== mine) {
                return;
            }
            if (!found.ok) {
                setState({ status: "failed" });
                return;
            }
            if (found.repos.length === 0) {
                setState({ status: "empty" });
                return;
            }
            setState({ status: "loading", loaded: 0, total: found.repos.length });
            const result: Loaded = await loadRepositories(gateway, found.repos, NOTHING_LOADED, (n, total) => {
                if (run.current === mine) {
                    setState({ status: "loading", loaded: n, total });
                }
            }, reads);
            if (run.current !== mine) {
                return;
            }
            loaded.current = result;
            // Every repository was refused or showed no sprint: nothing is included.
            setState(
                result.origins.length === 0 && result.failed.length === 0
                    ? { status: "empty" }
                    : { status: "ready", origins: result.origins, failed: result.failed, retrying: false },
            );
        })();
        return () => {
            run.current++;
        };
    }, [gateway, login, complete, listKey, attempt]);
    const retryFailed = (): void => {
        const failed: Repo[] = loaded.current.failed;
        if (!gateway || failed.length === 0) {
            return;
        }
        const mine: number = ++run.current;
        setState((s) => (s.status === "ready" ? { ...s, retrying: true } : s));
        void loadRepositories(gateway, failed, loaded.current, undefined, reads).then((result: Loaded) => {
            if (run.current !== mine) {
                return;
            }
            loaded.current = result;
            setState({ status: "ready", origins: result.origins, failed: result.failed, retrying: false });
        });
    };
    return { state, retryAll: () => setAttempt((n) => n + 1), retryFailed };
}

interface PageProps {
    gateway?: GitHubGateway;
    login?: string;
    reachable?: Repo[];
    complete?: boolean;
    // The per-repository reads. Only a test passes its own.
    reads?: Reads;
}

export function AllProjectsPage({ gateway, login, reachable = [], complete = false, reads }: PageProps): VNode {
    const { state, retryAll, retryFailed } = useAllProjectsLoad(gateway, login, reachable, complete, reads);
    return (
        <section class="rd-page" data-page="all-projects" aria-labelledby="rd-page-all-projects">
            <Eyebrow name="Grooming" />
            <h1 class="rd-text-view-title" id="rd-page-all-projects">All Projects</h1>
            {state.status === "waiting" && <p class="rd-groom-note" role="status">Loading repositories</p>}
            {state.status === "failed" && (
                <p class="rd-groom-note" role="alert">
                    Raiden could not look for your repositories. <button type="button" class="rd-btn" onClick={retryAll}>Try again</button>
                </p>
            )}
            {state.status === "empty" && <p class="rd-groom-note" role="note">{NO_SPRINTS_MESSAGE}</p>}
            {state.status === "loading" && (
                <p class="rd-groom-note" role="status">
                    Loaded {state.loaded} of {state.total}
                </p>
            )}
            {state.status === "ready" && (
                <>
                    {state.failed.length > 0 && (
                        <p class="rd-groom-note" role="alert">
                            Could not load {state.failed.map((r) => `${r.owner}/${r.name}`).join(", ")}.{" "}
                            <button type="button" class="rd-btn" disabled={state.retrying} onClick={retryFailed}>Try again</button>
                        </p>
                    )}
                    <ul class="rd-all-origins" aria-label="Origins">
                        {state.origins.map((o) => (
                            <li key={o.key} data-origin={o.key}>{o.name}</li>
                        ))}
                    </ul>
                </>
            )}
        </section>
    );
}
