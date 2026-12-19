// Finds one issue of the current repository by its number (epic #312, stories #315 and #318). The found issue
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

// The number's issue of this repository when the backlog load produced it, as a row or a parent crumb.
// The page shows it also in a collapsed epic or carry-over band, so it needs no lookup.
export function loadedMatch(issues: LiveIssue[], repo: Repo, number: number): LiveIssue | null {
    const name: string = `${repo.owner}/${repo.name}`.toLowerCase();
    return issues.find((i) => !i.hidden && i.number === number && i.repo.toLowerCase() === name) ?? null;
}

// The bands that show a loaded issue: its own band for a row, or the band of every row below it for
// a parent crumb.
export function bandsShowing(issues: LiveIssue[], assigned: Map<string, string | null>, match: LiveIssue): Set<string | null> {
    if (match.inQuery) {
        return new Set([assigned.get(match.id) ?? null]);
    }
    const byId: Map<string, LiveIssue> = new Map(issues.map((i) => [i.id, i]));
    const below = (issue: LiveIssue): boolean => {
        const seen: Set<string> = new Set();
        let at: LiveIssue | undefined = issue;
        while (at && at.id !== match.id && !seen.has(at.id)) {
            seen.add(at.id);
            at = at.parentId ? byId.get(at.parentId) : undefined;
        }
        return at?.id === match.id;
    };
    return new Set(issues.filter((i) => i.inQuery && below(i)).map((i) => assigned.get(i.id) ?? null));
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

// Why a lookup failed. GitHub answers the same way for an issue that does not exist and one the lead
// cannot read, so both are "not-found" (D6).
export type LookupCause = "not-found" | "network" | Exclude<BacklogCause, "cannot-read">;

export type FoundLoad = { ok: true; issue: LiveIssue } | { ok: false; cause: LookupCause };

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
    // The backlog's causes do not tell a network failure apart, so it is noted on the way through.
    let network: boolean = false;
    const watched: GitHubGateway = {
        request: async (request) => {
            const result = await gateway.request(request);
            network = !result.ok && result.kind === "network";
            return result;
        },
    };
    try {
        // A refusal of the issue, or of the whole repository, is an answer: the lead cannot read it.
        const { data, errors } = await graphql(watched, query, variables, (e) =>
            (e.type === "NOT_FOUND" || e.type === "FORBIDDEN") && Array.isArray(e.path) && e.path[0] === "repository" &&
            (e.path.length === 1 || (e.path.length === 2 && e.path[1] === "issue")),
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
        return { ok: false, cause: cause === "cannot-read" ? "not-found" : network ? "network" : cause };
    }
}

const FAILED: Record<Exclude<LookupCause, "not-found">, string> = {
    network: "GitHub could not be reached. Check your connection.",
    "rate-limit": "GitHub's rate limit was reached. Wait a few minutes, then try again.",
    "signed-out": "You are signed out of GitHub. Sign in, then try again.",
    other: "GitHub refused the request or sent an answer Raiden could not read.",
};

// The line shown for a failed lookup, and whether a retry can help (D6).
export function lookupMessage(number: number, cause: LookupCause): { text: string; retry: boolean } {
    return cause === "not-found"
        ? { text: `Issue #${number} was not found, or you cannot read it.`, retry: false }
        : { text: `Issue #${number} could not load. ${FAILED[cause]}`, retry: true };
}

export interface Lookup {
    issue: LiveIssue | null;
    failure: { number: number; cause: LookupCause } | null;
    // Sends the lookup again, and nothing else.
    retry: () => void;
}

// The lookup of the number. A null number looks nothing up. The answer is kept with what it was
// read for, and an answer for anything else is dropped, a success or a failure (D7).
export function useFoundIssue(gateway: GitHubGateway, repo: Repo | null, login: string, source: SyncSource | null, number: number | null): Lookup {
    const key: string | null =
        repo && number !== null ? JSON.stringify([login, repo.owner, repo.name, repo.url, source?.project, source?.field, number]) : null;
    const [state, setState] = useState<{ key: string; result: FoundLoad } | null>(null);
    const [attempt, setAttempt] = useState<number>(0);
    useEffect(() => {
        if (key === null) {
            return;
        }
        let live = true;
        const timer = setTimeout(() => {
            void loadFoundIssue(gateway, repo!, number!, source).then((result: FoundLoad) => {
                if (live) {
                    setState({ key, result });
                }
            });
        }, LOOKUP_PAUSE_MS);
        return () => {
            live = false;
            clearTimeout(timer);
            setState(null);
        };
    }, [gateway, key, attempt]);
    const result: FoundLoad | null = state !== null && state.key === key ? state.result : null;
    return {
        issue: result?.ok ? result.issue : null,
        failure: result !== null && !result.ok ? { number: number!, cause: result.cause } : null,
        retry: () => setAttempt((n) => n + 1),
    };
}

// The one line above the backlog for a failed lookup. The bands stay as they are (D6).
export function LookupMessage({ number, cause, onRetry }: { number: number; cause: LookupCause; onRetry: () => void }): VNode {
    const message = lookupMessage(number, cause);
    return (
        <div class="rd-backlog__empty rd-lb-lookup">
            <p class="rd-text-small" role="status">
                {message.text}
            </p>
            {message.retry && (
                <button type="button" class="rd-btn rd-btn--sm" onClick={onRetry}>
                    Try again
                </button>
            )}
        </div>
    );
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
