// The Features page (epic #444, story #447): how the repository's features and concepts connect.
// It loads the graph each time it opens, on Try again and when the repository changes, and writes
// nothing to GitHub.
import type { VNode } from "preact";
import { useEffect, useState } from "preact/hooks";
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
    nothing: "Nothing to show yet.",
    empty: "Nothing to show yet. This page updates after the next distill merge.",
} as const;

// The answer for the current repository and person. An answer for an earlier repository, person or
// attempt reads as loading.
function useFeatures(live: LiveSource, repo: Repo | null, attempt: number): FeaturesAnswer | null {
    const key: string = JSON.stringify([live.login, repo?.owner, repo?.name, attempt]);
    const [state, setState] = useState<{ key: string; answer: FeaturesAnswer } | null>(null);
    useEffect(() => {
        if (!repo) {
            return;
        }
        let active = true;
        void loadFeatures(live.gateway, repo, (answer: FeaturesAnswer) => {
            if (active) {
                setState({ key, answer });
            }
        });
        return () => {
            active = false;
        };
    }, [live.gateway, key]);
    return state !== null && state.key === key ? state.answer : null;
}

function messageFor(answer: FeaturesAnswer | null): string | null {
    switch (answer?.state) {
        case undefined:
            return FEATURE_MESSAGES.loading;
        case "current":
            return answer.graph?.nodes.length ? null : FEATURE_MESSAGES.empty;
        case "building":
            return FEATURE_MESSAGES.building;
        case "failed":
            return FEATURE_MESSAGES.failed;
        case "missing-file-access":
            return answer.alsoMissingPullAccess ? FEATURE_MESSAGES.both : FEATURE_MESSAGES.files;
        case "missing-pull-request-access":
            return FEATURE_MESSAGES.pulls;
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
            <div role="status">{message && <p class="rd-features__status">{message}</p>}</div>
            {answer?.state === "failed" && (
                <button type="button" class="rd-btn rd-features__retry" onClick={() => setAttempt(attempt + 1)}>
                    Try again
                </button>
            )}
            {answer?.graph && answer.graph.nodes.length > 0 && <GraphView key={`${repo?.owner}/${repo?.name}`} graph={answer.graph} />}
        </section>
    );
}
