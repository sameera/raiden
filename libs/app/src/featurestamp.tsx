// Where a feature graph comes from (epic #444, story #448; D6): the commit its concept pages were
// read at, and when it was built. Titles and states of issues come from that time, not the commit.
import type { VNode } from "preact";
import type { FeatureGraph } from "./featuresread.ts";
import { ExternalLink } from "./links.tsx";
import type { Repo } from "./repo.tsx";

export const shortCommit = (commit: string): string => commit.slice(0, 7);

export const commitUrl = (repo: Repo, commit: string): string => `${repo.url}/commit/${commit}`;

// In the person's local time zone.
export function builtTime(builtAt: string): string {
    return new Date(builtAt).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
}

export function GraphStamp({ repo, graph }: { repo: Repo; graph: FeatureGraph }): VNode {
    return (
        <p class="rd-features__stamp rd-text-small">
            Commit{" "}
            <ExternalLink href={commitUrl(repo, graph.commit)}>{shortCommit(graph.commit)}</ExternalLink>
            {" · Built "}
            <time dateTime={graph.builtAt}>{builtTime(graph.builtAt)}</time>
        </p>
    );
}
