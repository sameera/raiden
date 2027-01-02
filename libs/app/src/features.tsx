// The Features page (epic #444, stories #447 and #449): how the repository's features and concepts
// connect. It loads the graph each time it opens, on Try again and when the repository changes, and
// writes nothing to GitHub. An earlier graph stays on the page while a newer one is on its way.
import type { VNode } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";
import { Eyebrow } from "./eyebrow.tsx";
import { loadFeatures, type FeaturesAnswer } from "./featuresread.ts";
import { GraphStamp } from "./featurestamp.tsx";
import { GraphView } from "./graphview.tsx";
import type { LiveSource } from "./livebacklog.tsx";
import { useRepo, type Repo } from "./repo.tsx";

const APPROVE: string = "An organization owner must approve it for Raiden's GitHub App. Then sign out and sign in again.";

export const FEATURE_MESSAGES = {
    loading: "Loading the graph…",
    building: "The graph is being built.",
    failed: "The graph could not be loaded.",
    files: `Raiden needs read-only access to this repository's files. ${APPROVE}`,
    pulls: `Raiden needs read-only access to this repository's pull requests. ${APPROVE}`,
    both: `Raiden needs read-only access to this repository's files and pull requests. ${APPROVE}`,
    newerBuilding: "A newer graph is being built.",
    newerFailed: "A newer graph could not be built. The next opening tries again.",
    checkFailed: "Raiden could not check for a newer graph. The next opening tries again.",
    nothing: "Nothing to show yet.",
    empty: "Nothing to show yet. This page updates after the next distill merge.",
} as const;

// The answer for the current repository and person. An answer for an earlier repository, person or
// attempt reads as loading, also after a return to it.
function useFeatures(live: LiveSource, repo: Repo | null, attempt: number): FeaturesAnswer | null {
    const key: string = JSON.stringify([live.login, repo?.owner, repo?.name, attempt]);
    // A new object for each change, so that only this load's answers show.
    const load: object = useMemo(() => ({}), [live.gateway, key]);
    const [state, setState] = useState<{ load: object; answer: FeaturesAnswer } | null>(null);
    useEffect(() => {
        if (!repo) {
            return;
        }
        let active = true;
        const show = (answer: FeaturesAnswer): void => {
            if (active) {
                setState({ load, answer });
            }
        };
        void loadFeatures(live.gateway, repo, show, () => active);
        return () => {
            active = false;
        };
    }, [load]);
    return state !== null && state.load === load ? state.answer : null;
}

// The access message. Beside an earlier graph it also says which of the check and the build failed.
function accessMessage(answer: FeaturesAnswer & { during?: "check" | "build" }, access: string): string {
    if (!answer.graph) {
        return access;
    }
    return `${answer.during === "build" ? "A newer graph could not be built." : "Raiden could not check for a newer graph."} ${access}`;
}

// The page's message. Beside an empty graph, each other message also says that nothing shows yet.
function messageFor(answer: FeaturesAnswer | null): string | null {
    const message: string | null = stateMessage(answer);
    const saysSo: boolean = answer?.state === "current" || answer?.state === "nothing-to-show";
    return !saysSo && answer?.graph?.nodes.length === 0 ? `${message} ${FEATURE_MESSAGES.nothing}` : message;
}

function stateMessage(answer: FeaturesAnswer | null): string | null {
    switch (answer?.state) {
        case undefined:
            return FEATURE_MESSAGES.loading;
        case "current":
            return answer.graph?.nodes.length ? null : FEATURE_MESSAGES.empty;
        case "building":
            return answer.graph ? FEATURE_MESSAGES.newerBuilding : FEATURE_MESSAGES.building;
        case "failed":
            return answer.graph ? FEATURE_MESSAGES.newerFailed : FEATURE_MESSAGES.failed;
        case "check-failed":
            return FEATURE_MESSAGES.checkFailed;
        case "missing-file-access":
            return accessMessage(answer, answer.alsoMissingPullAccess ? FEATURE_MESSAGES.both : FEATURE_MESSAGES.files);
        case "missing-pull-request-access":
            return accessMessage(answer, FEATURE_MESSAGES.pulls);
        case "nothing-to-show":
            return FEATURE_MESSAGES.nothing;
    }
}

export function FeaturesPage({ live }: { live: LiveSource }): VNode {
    const repo: Repo | null = useRepo();
    const [attempt, setAttempt] = useState<number>(0);
    const answer: FeaturesAnswer | null = useFeatures(live, repo, attempt);
    const message: string | null = messageFor(answer);
    return (
        <section class="rd-page rd-features" aria-labelledby="rd-page-features">
            <Eyebrow name="Features" />
            <h1 class="rd-text-view-title" id="rd-page-features">
                Features
            </h1>
            {repo && answer?.graph && <GraphStamp repo={repo} graph={answer.graph} />}
            {/* The region stays, so a screen reader hears each new message. */}
            <div role="status">
                {message && (
                    <p class="rd-features__status">
                        {answer?.state === "building" && <span class="rd-features__spinner" aria-hidden="true" />}
                        {message}
                    </p>
                )}
            </div>
            {answer?.state === "failed" && !answer.graph && (
                <button type="button" class="rd-btn rd-features__retry" onClick={() => setAttempt(attempt + 1)}>
                    Try again
                </button>
            )}
            {answer?.graph && answer.graph.nodes.length > 0 && <GraphView key={`${repo?.owner}/${repo?.name}`} repo={repo!} graph={answer.graph} />}
        </section>
    );
}
