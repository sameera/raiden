// The current sprint and its progress (D10, story #91). Progress counts every issue of the
// repository whose iteration on the sync source is the current sprint, open and closed, read
// through the gateway from the source project's items. The read is complete or fails the load.
import type { GitHubGateway } from "./gateway.ts";
import { graphql, isRecord, LoadFailed, type BacklogCause } from "./backlogload.ts";
import type { Sprint, SyncSource } from "./groomingsync.ts";
import type { Repo } from "./repo.tsx";

export interface Progress {
    sprint: string;
    closed: number;
    total: number;
}

// Today's local calendar date, "YYYY-MM-DD".
export function localToday(now: Date = new Date()): string {
    const pad = (n: number): string => String(n).padStart(2, "0");
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// The sprint whose dates include today. When several do, the earliest start wins.
export function currentSprint(sprints: Sprint[], today: string): Sprint | null {
    const open: Sprint[] = sprints
        .filter((s) => s.start <= today && today <= s.end)
        .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end) || a.id.localeCompare(b.id));
    return open[0] ?? null;
}

const PROGRESS: string = `query Progress($project: ID!, $cursor: String, $filter: String) {
  node(id: $project) {
    ... on ProjectV2 {
      items(first: 100, after: $cursor, query: $filter) {
        pageInfo { hasNextPage endCursor }
        nodes {
          content { ... on Issue { state repository { nameWithOwner } } }
          fieldValues(first: 50) {
            pageInfo { hasNextPage }
            nodes { ... on ProjectV2ItemFieldIterationValue { iterationId field { ... on ProjectV2IterationField { id } } } }
          }
        }
      }
    }
  }
}`;
const MAX_PAGES: number = 200;

// GitHub's own filter for the project's items, as in the project's views: this repository's items
// in the sprint, by the field's name and the sprint's name. It only narrows the read; every item
// is still checked below by repository, field and iteration identity. A key GitHub does not know
// matches no item, so the filter is used only when both names are plain enough to write safely,
// and the read falls back to every item otherwise. Checked on real GitHub on 2026-11-28: the
// filter returned exactly the items the full read counts.
const SIMPLE_FIELD: RegExp = /^[A-Za-z0-9_-]+$/;
const SAFE_VALUE: RegExp = /^[^"\\\n]+$/;
export function sprintFilter(source: SyncSource, sprint: Sprint): string | null {
    const field: string | undefined = source.fieldName;
    if (!field || !SIMPLE_FIELD.test(field) || !SAFE_VALUE.test(sprint.name)) {
        return null;
    }
    return `${field.toLowerCase()}:"${sprint.name}"`;
}

export function progressFilter(repo: Repo, source: SyncSource, sprint: Sprint): string | null {
    const filter: string | null = sprintFilter(source, sprint);
    return filter === null ? null : `repo:${repo.owner}/${repo.name} ${filter}`;
}

export type ProgressLoad = { ok: true; progress: Progress } | { ok: false; cause: BacklogCause };

export async function loadProgress(gateway: GitHubGateway, repo: Repo, source: SyncSource, sprint: Sprint): Promise<ProgressLoad> {
    const name: string = `${repo.owner}/${repo.name}`.toLowerCase();
    let closed: number = 0;
    let total: number = 0;
    const filter: string | null = progressFilter(repo, source, sprint);
    try {
        let cursor: string | null = null;
        for (let page = 0; ; page++) {
            if (page >= MAX_PAGES) {
                throw new LoadFailed("other");
            }
            const { data } = await graphql(gateway, PROGRESS, { project: source.project, cursor, filter });
            const items: unknown = isRecord(data.node) ? data.node.items : undefined;
            if (!isRecord(items) || !isRecord(items.pageInfo) || !Array.isArray(items.nodes)) {
                throw new LoadFailed(data.node === null ? "cannot-read" : "other");
            }
            for (const item of items.nodes) {
                if (!isRecord(item) || !isRecord(item.fieldValues) || !isRecord(item.fieldValues.pageInfo) || !Array.isArray(item.fieldValues.nodes)) {
                    throw new LoadFailed("other");
                }
                if (item.fieldValues.pageInfo.hasNextPage !== false) {
                    throw new LoadFailed("other");
                }
                const content: unknown = item.content;
                if (!isRecord(content) || !isRecord(content.repository) || typeof content.repository.nameWithOwner !== "string") {
                    continue;
                }
                if (content.repository.nameWithOwner.toLowerCase() !== name) {
                    continue;
                }
                const inSprint: boolean = item.fieldValues.nodes.some(
                    (v: unknown) => isRecord(v) && v.iterationId === sprint.iteration && isRecord(v.field) && v.field.id === source.field,
                );
                if (inSprint) {
                    total++;
                    if (content.state === "CLOSED") {
                        closed++;
                    }
                }
            }
            if (items.pageInfo.hasNextPage !== true) {
                break;
            }
            if (typeof items.pageInfo.endCursor !== "string") {
                throw new LoadFailed("other");
            }
            cursor = items.pageInfo.endCursor;
        }
    } catch (error) {
        return { ok: false, cause: error instanceof LoadFailed ? error.cause : "other" };
    }
    return { ok: true, progress: { sprint: sprint.id, closed, total } };
}
