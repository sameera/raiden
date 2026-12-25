// The pull request read (epic #363, story #386, D12): the open pull requests GitHub says will close
// each listed issue or epic. It is apart from the list read, so it can fail alone. The answer counts
// only when every request succeeded and could be read.
import type { ClosingPull } from "./activebadges.ts";
import { graphql, isRecord, type LiveIssue } from "./backlogload.ts";
import type { GitHubGateway } from "./gateway.ts";

const BATCH: number = 100;

// GitHub leaves merged and closed pull requests out of this field unless asked for them.
const PULLS: string = `query ActiveSprintPulls($ids: [ID!]!) {
  nodes(ids: $ids) { ... on Issue { id closedByPullRequestsReferences(first: 100) { pageInfo { hasNextPage } nodes { state isDraft } } } }
}`;

function readPull(value: unknown): ClosingPull {
    if (!isRecord(value) || typeof value.state !== "string" || typeof value.isDraft !== "boolean") {
        throw new Error("unreadable pull requests");
    }
    return { state: value.state, draft: value.isDraft };
}

async function readBatch(gateway: GitHubGateway, ids: string[]): Promise<[string, ClosingPull[]][]> {
    const { data } = await graphql(gateway, PULLS, { ids });
    if (!Array.isArray(data.nodes) || data.nodes.length !== ids.length) {
        throw new Error("unreadable pull requests");
    }
    return data.nodes.map((node: unknown, at: number): [string, ClosingPull[]] => {
        const pulls: unknown = isRecord(node) && node.id === ids[at] ? node.closedByPullRequestsReferences : null;
        if (!isRecord(pulls) || !Array.isArray(pulls.nodes) || !isRecord(pulls.pageInfo) || pulls.pageInfo.hasNextPage !== false) {
            throw new Error("unreadable pull requests");
        }
        return [ids[at]!, pulls.nodes.map(readPull)];
    });
}

// The closing pull requests by issue identity, or null when they could not all be read. A closed
// issue reads Done whatever its pull requests, so only open ones are asked about.
export async function loadPulls(gateway: GitHubGateway, issues: LiveIssue[]): Promise<Map<string, ClosingPull[]> | null> {
    const ids: string[] = issues.filter((i) => i.state !== "CLOSED").map((i) => i.id);
    const requests: Promise<[string, ClosingPull[]][]>[] = [];
    try {
        for (let at = 0; at < ids.length; at += BATCH) {
            requests.push(readBatch(gateway, ids.slice(at, at + BATCH)));
        }
        return new Map((await Promise.all(requests)).flat());
    } catch {
        return null;
    }
}
