// The read of a repository's feature graph (epic #444, story #447). The page asks Raiden's backend
// for the kept graph, and asks a second time, to build one, when the backend says a build is due
// (D4). The graph is held only by the page that asked for it.
import type { GitHubResult } from "@raiden/shared";
import type { GitHubGateway } from "./gateway.ts";
import { isRecord } from "./backlogload.ts";
import type { GraphData, GraphEdge, GraphNode } from "./graphlayout.ts";
import type { Repo } from "./repo.tsx";

export const FEATURES_PATH: string = "/features/graph";

export interface FeatureGraph extends GraphData {
    commit: string;
    builtAt: string;
}

export type FeaturesState = "current" | "building" | "nothing-to-show" | "missing-file-access" | "missing-pull-request-access";

export type FeaturesAnswer =
    | { state: FeaturesState; graph?: FeatureGraph; alsoMissingPullAccess?: boolean }
    | { state: "failed"; graph?: FeatureGraph };

const FAILED: FeaturesAnswer = { state: "failed" };
const STATES: readonly string[] = ["current", "build-due", "building", "nothing-to-show", "missing-file-access", "missing-pull-request-access"];

function isNode(value: unknown): value is GraphNode {
    return isRecord(value) && typeof value.id === "string" && typeof value.title === "string" && (value.type === "feature" || value.type === "concept");
}

function isEdge(value: unknown): value is GraphEdge {
    return isRecord(value) && typeof value.s === "string" && typeof value.t === "string" && (value.epics === undefined || Array.isArray(value.epics));
}

function readGraph(value: unknown): FeatureGraph | null {
    if (!isRecord(value) || typeof value.commit !== "string" || typeof value.builtAt !== "string") {
        return null;
    }
    const { nodes, edges } = value;
    if (!Array.isArray(nodes) || !nodes.every(isNode) || !Array.isArray(edges) || !edges.every(isEdge)) {
        return null;
    }
    return { ...value, commit: value.commit, builtAt: value.builtAt, nodes, edges };
}

interface Reply {
    state: string;
    graph?: FeatureGraph;
    alsoMissingPullAccess: boolean;
}

async function ask(gateway: GitHubGateway, repo: Repo, build: boolean): Promise<Reply | null> {
    let result: GitHubResult;
    try {
        result = await gateway.request({ to: "backend", path: FEATURES_PATH, method: "POST", body: { owner: repo.owner, name: repo.name, ...(build ? { build } : {}) } });
    } catch {
        return null;
    }
    if (!result.ok || !isRecord(result.body) || typeof result.body.state !== "string" || !STATES.includes(result.body.state)) {
        return null;
    }
    const { state, graph, alsoMissing } = result.body;
    const read: FeatureGraph | null = graph === undefined ? null : readGraph(graph);
    if ((graph !== undefined && !read) || (state === "current" && !read)) {
        return null;
    }
    return { state, graph: read ?? undefined, alsoMissingPullAccess: alsoMissing === "pull-request-access" };
}

const answerOf = (reply: Reply, graph: FeatureGraph | undefined): FeaturesAnswer => ({
    state: reply.state as FeaturesState,
    graph,
    alsoMissingPullAccess: reply.alsoMissingPullAccess,
});

// Opens the repository's graph. `show` gets each answer as it comes: when a build is due, first
// that one is being built, then what the build answered.
export async function loadFeatures(gateway: GitHubGateway, repo: Repo, show: (answer: FeaturesAnswer) => void): Promise<void> {
    const opened: Reply | null = await ask(gateway, repo, false);
    if (!opened) {
        show(FAILED);
        return;
    }
    if (opened.state !== "build-due") {
        show(answerOf(opened, opened.graph));
        return;
    }
    show({ state: "building", graph: opened.graph });
    const built: Reply | null = await ask(gateway, repo, true);
    if (!built || built.state === "build-due") {
        show({ state: "failed", graph: opened.graph });
        return;
    }
    show(answerOf(built, built.graph ?? opened.graph));
}
