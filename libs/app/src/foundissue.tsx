// Finds one issue of the current repository by its number (epic #312, story #315). The found issue
// is held in page memory only, while its number stays in the search box, and never joins the
// loaded backlog (D4).
import type { VNode } from "preact";
import { useEffect, useState } from "preact/hooks";
import { graphql, isRecord, LoadFailed, QUERY_SELECTION, readIssue, type BacklogCause, type LiveIssue } from "./backlogload.ts";
import { assignBands, shownBands } from "./bandrows.tsx";
import type { GitHubGateway } from "./gateway.ts";
import type { Sprint, SyncSource } from "./groomingsync.ts";
import { LiveRef } from "./livebacklog.tsx";
import type { Repo } from "./repo.tsx";
import { projectItemsSelection, readValues } from "./sprintvalues.ts";

// How long the typing must pause before a lookup is sent (D1).
export const LOOKUP_PAUSE_MS: number = 300;
// The largest number GitHub's query takes.
const MAX_NUMBER: number = 2147483647;

// The number the search text asks for: digits only, once spaces and one leading "#" are removed.
export function numberQuery(text: string): number | null {
    const bare: string = text.trim().replace(/^#/, "");
    return /^\d+$/.test(bare) ? Number(bare) : null;
}

// Whether the page already shows the number's issue of this repository, as a row or a parent crumb.
export function onScreen(issues: LiveIssue[], repo: Repo, number: number): boolean {
    const name: string = `${repo.owner}/${repo.name}`.toLowerCase();
    return issues.some((i) => !i.hidden && i.number === number && i.repo.toLowerCase() === name);
}

// The sprint whose band the found issue goes in, by the rule loaded issues follow; null is the side
// sheet. `moved` holds the lead's own moves, which stay on top.
export function foundBand(
    issue: LiveIssue,
    sprints: Sprint[],
    source: SyncSource | null,
    assignments: Map<string, string | null>,
    moved: Map<string, string | null>,
): string | null {
    const band: string | null = moved.has(issue.id)
        ? moved.get(issue.id)!
        : (shownBands(assignBands([issue], sprints, source), sprints, assignments, source !== null).get(issue.id) ?? null);
    return sprints.some((s) => s.id === band) ? band : null;
}

export type FoundLoad = { ok: true; issue: LiveIssue } | { ok: false; cause: "not-found" | BacklogCause };

const NOT_FOUND: FoundLoad = { ok: false, cause: "not-found" };

// One read of one issue, as the signed-in lead, with no parents or children (D2). A pull request
// is no issue to GitHub here, so its number is not found.
export async function loadFoundIssue(gateway: GitHubGateway, repo: Repo, number: number, source: SyncSource | null): Promise<FoundLoad> {
    if (number > MAX_NUMBER) {
        return NOT_FOUND;
    }
    const byName: boolean = source?.fieldName !== undefined && source.fieldName !== "";
    const query: string = `query FoundIssue($owner: String!, $name: String!, $number: Int!${byName ? ", $field: String!" : ""}) {
  repository(owner: $owner, name: $name) { issue(number: $number) { ${QUERY_SELECTION.replace(/ parent \{ id \}$/, "")} ${source ? projectItemsSelection(byName) : ""} } }
}`;
    const variables: Record<string, unknown> = { owner: repo.owner, name: repo.name, number, ...(byName ? { field: source!.fieldName } : {}) };
    try {
        const { data, errors } = await graphql(gateway, query, variables, (e) =>
            (e.type === "NOT_FOUND" || e.type === "FORBIDDEN") && Array.isArray(e.path) && e.path.length === 2 && e.path[0] === "repository" && e.path[1] === "issue",
        );
        const node: unknown = isRecord(data.repository) ? data.repository.issue : null;
        if (node === null) {
            return NOT_FOUND;
        }
        // An accepted error must come with no issue.
        if (errors.length > 0 || !isRecord(node) || node.number !== number) {
            return { ok: false, cause: "other" };
        }
        const read: Map<string, LiveIssue> = new Map();
        readIssue(node, true, read, new Set());
        const issue: LiveIssue = read.get(node.id as string)!;
        return { ok: true, issue: source ? { ...issue, iterations: readValues(node, issue.id, source, byName) } : issue };
    } catch (error) {
        const cause: BacklogCause = error instanceof LoadFailed ? error.cause : "other";
        return cause === "cannot-read" ? NOT_FOUND : { ok: false, cause };
    }
}

// The found issue for the number, or null. A null number looks nothing up. The answer is kept with
// what it was read for, and an answer for anything else is dropped (D7).
export function useFoundIssue(gateway: GitHubGateway, repo: Repo | null, login: string, source: SyncSource | null, number: number | null): LiveIssue | null {
    const key: string | null =
        repo && number !== null ? JSON.stringify([login, repo.owner, repo.name, repo.url, source?.project, source?.field, number]) : null;
    const [state, setState] = useState<{ key: string; issue: LiveIssue } | null>(null);
    useEffect(() => {
        if (key === null) {
            return;
        }
        let live = true;
        const timer = setTimeout(() => {
            void loadFoundIssue(gateway, repo!, number!, source).then((result: FoundLoad) => {
                if (live && result.ok) {
                    setState({ key, issue: result.issue });
                }
            });
        }, LOOKUP_PAUSE_MS);
        return () => {
            live = false;
            clearTimeout(timer);
            setState(null);
        };
    }, [gateway, key]);
    return state !== null && state.key === key ? state.issue : null;
}

// A found issue's row. It is for reading only: it cannot be dragged or moved, and it has no menu.
export function FoundRow({ issue, current }: { issue: LiveIssue; current: Repo | null }): VNode {
    return (
        <div class="rd-bl-row rd-lb-found" data-num={issue.number} data-id={issue.id}>
            <span class="rd-lb-toggle-space" aria-hidden="true" />
            <LiveRef issue={issue} current={current} closed={issue.state === "CLOSED"} />
        </div>
    );
}
