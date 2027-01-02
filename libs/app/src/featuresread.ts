// The read of a repository's feature graph (epic #444, stories #447 and #449). The page asks
// Raiden's backend for the kept graph, and asks a second time, to build one, when the backend says
// a build is due. While another build runs it asks for the state again (D4). The graph is held only
// by the page that asked for it (D17).
import type { GitHubResult } from "@raiden/shared";
import type { GitHubGateway } from "./gateway.ts";
import { isRecord } from "./backlogload.ts";
import type { GraphData, GraphEdge, GraphNode } from "./graphlayout.ts";
import type { Repo } from "./repo.tsx";

export const FEATURES_PATH: string = "/features/graph";
// How long the page waits before it asks again while a build runs.
export const ASK_AGAIN_MS: number = 3000;

// One decision of a concept page's log.
export interface LogEntry {
    date: string;
    issues: number[];
    title: string;
    text: string;
}

export interface FeatureNode extends GraphNode {
    // A feature's issue number.
    number?: number;
    aliases: string[];
    summary: string;
    // A concept's decision log, and the other concepts its page lists.
    log?: LogEntry[];
    touches?: string[];
}

export interface FeatureEpic {
    title: string;
    open: boolean;
    // The issue number of the feature it belongs to.
    feature: number;
}

export interface FeatureGraph extends GraphData {
    nodes: FeatureNode[];
    // The epics by their issue numbers.
    epics: Record<number, FeatureEpic>;
    commit: string;
    builtAt: string;
}

export type FeaturesState = "current" | "building" | "check-failed" | "nothing-to-show" | "missing-file-access" | "missing-pull-request-access";

export type FeaturesAnswer =
    // `during` names the request that gave the answer: a check for newer merges, or a build.
    | { state: FeaturesState; graph?: FeatureGraph; alsoMissingPullAccess?: boolean; during?: "check" | "build" }
    | { state: "failed"; graph?: FeatureGraph };

const FAILED: FeaturesAnswer = { state: "failed" };
const STATES: readonly string[] = ["current", "build-due", "building", "check-failed", "nothing-to-show", "missing-file-access", "missing-pull-request-access"];

const isList = (value: unknown): boolean => value === undefined || Array.isArray(value);

function isNode(value: unknown): value is FeatureNode {
    return (
        isRecord(value) &&
        typeof value.id === "string" &&
        typeof value.title === "string" &&
        (value.type === "feature" || value.type === "concept") &&
        typeof value.summary === "string" &&
        Array.isArray(value.aliases) &&
        isList(value.log) &&
        isList(value.touches)
    );
}

function isEdge(value: unknown): value is GraphEdge {
    return isRecord(value) && typeof value.s === "string" && typeof value.t === "string" && (value.epics === undefined || Array.isArray(value.epics));
}

function readGraph(value: unknown): FeatureGraph | null {
    if (!isRecord(value) || typeof value.commit !== "string" || typeof value.builtAt !== "string") {
        return null;
    }
    const { nodes, edges, epics } = value;
    if (!Array.isArray(nodes) || !nodes.every(isNode) || !Array.isArray(edges) || !edges.every(isEdge) || !isRecord(epics)) {
        return null;
    }
    return { commit: value.commit, builtAt: value.builtAt, nodes, edges, epics: epics as FeatureGraph["epics"] };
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

// Opens the repository's graph. `show` gets each answer as it comes. The page waits and asks again
// while a build runs, for as long as `active` says it is still open.
export async function loadFeatures(gateway: GitHubGateway, repo: Repo, show: (answer: FeaturesAnswer) => void, active: () => boolean = () => true): Promise<void> {
    let held: FeatureGraph | undefined;
    // The same graph stays the same object, so the picture is not placed again.
    const keep = (graph: FeatureGraph | undefined): FeatureGraph | undefined => {
        if (graph && (graph.commit !== held?.commit || graph.builtAt !== held.builtAt)) {
            held = graph;
        }
        return held;
    };
    const answer = (reply: Reply, during: "check" | "build"): void =>
        show({ state: reply.state as FeaturesState, graph: keep(reply.graph), alsoMissingPullAccess: reply.alsoMissingPullAccess, during });

    let reply: Reply | null = await ask(gateway, repo, false);
    let waited: boolean = false;
    for (;;) {
        if (!reply) {
            show(held ? { state: "check-failed", graph: held } : FAILED);
            return;
        }
        const before: FeatureGraph | undefined = held;
        const graph: FeatureGraph | undefined = keep(reply.graph);
        if (reply.state === "building") {
            show({ state: "building", graph });
            await new Promise<void>((done) => setTimeout(done, ASK_AGAIN_MS));
            if (!active()) {
                return;
            }
            waited = true;
            reply = await ask(gateway, repo, false);
            continue;
        }
        if (reply.state !== "build-due") {
            answer(reply, "check");
            return;
        }
        // A build still due after a wait, with nothing new kept, means that build failed. The
        // page starts none by itself.
        if (waited && graph === before) {
            show({ state: "failed", graph });
            return;
        }
        show({ state: "building", graph });
        const built: Reply | null = await ask(gateway, repo, true);
        if (!built || built.state === "build-due") {
            show({ state: "failed", graph });
            return;
        }
        if (built.state !== "building") {
            answer(built, "build");
            return;
        }
        reply = built;
    }
}
