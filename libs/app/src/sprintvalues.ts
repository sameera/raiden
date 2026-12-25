// Each query issue's sprint value (D6), read after the backlog search and the Grooming sync have
// both answered. The search pages run one after another, so the sprint values are read here
// instead, by issue identity, in batches sent all at once, the way the ancestor rounds are.
// Only the value the bands use is read: the iteration on the sync source's project and field.
// When the project read already carried those values (projectbacklog.ts), this step is skipped.
import type { GitHubGateway } from "./gateway.ts";
import { graphql, isRecord, LoadFailed, type BacklogCause, type IterationValue, type LiveIssue } from "./backlogload.ts";
import type { SyncSource } from "./groomingsync.ts";
import { logTiming, span } from "./timing.ts";

// Issues per request. Measured on 2026-12-03 on github/roadmap, 379 issues on projects: batches of
// 25 to 50 took 0.7 to 1.0 s in all; 100 was slower and 10 less steady.
export const SPRINT_BATCH: number = 25;
const ITEMS: number = 50;
export const ITERATION: string = "... on ProjectV2ItemFieldIterationValue { iterationId field { ... on ProjectV2IterationField { id } } }";

// One issue's project items: the value of the field with the name in $field, or every value.
// `archived` also asks whether each item is archived.
export function projectItemsSelection(byName: boolean, archived: boolean = false): string {
    const value: string = byName ? `fieldValueByName(name: $field) { ${ITERATION} }` : `fieldValues(first: ${ITEMS}) { pageInfo { hasNextPage } nodes { ${ITERATION} } }`;
    return `projectItems(first: ${ITEMS}) { pageInfo { hasNextPage } nodes { ${archived ? "isArchived " : ""}project { id } ${value} } }`;
}

// The field's value by its name, one value per project item. GitHub has no read by field identity,
// so the identity is still checked below. A project with no field of that name gives no value.
const BY_NAME: string = `query SprintValues($ids: [ID!]!, $field: String!) {
  nodes(ids: $ids) { ... on Issue { id ${projectItemsSelection(true)} } }
}`;
// With no field name from the backend, every value of each item is read and matched by identity.
const ALL_VALUES: string = `query SprintValues($ids: [ID!]!) {
  nodes(ids: $ids) { ... on Issue { id ${projectItemsSelection(false)} } }
}`;

export type SprintValuesLoad = { ok: true; issues: LiveIssue[] } | { ok: false; cause: BacklogCause };

// The source's iteration in one item's value, or null. The project read uses it too, so both reads
// apply the same identity check.
export function iterationOf(value: unknown, source: SyncSource, project: string): IterationValue | null {
    if (value === null || value === undefined) {
        return null;
    }
    if (!isRecord(value)) {
        throw new LoadFailed("other");
    }
    if (typeof value.iterationId !== "string" || !isRecord(value.field) || value.field.id !== source.field || project !== source.project) {
        return null;
    }
    return { project, field: source.field, iteration: value.iterationId };
}

// The source's iteration values of one issue. GitHub reports whether more project items or values
// exist; then the step fails, so no issue lands in the wrong band (G24).
export function readValues(node: unknown, id: string, source: SyncSource, byName: boolean): IterationValue[] {
    if (!isRecord(node) || node.id !== id || !isRecord(node.projectItems)) {
        throw new LoadFailed("other");
    }
    const items = node.projectItems;
    if (!isRecord(items.pageInfo) || items.pageInfo.hasNextPage !== false || !Array.isArray(items.nodes)) {
        throw new LoadFailed("other");
    }
    const out: IterationValue[] = [];
    for (const item of items.nodes) {
        if (!isRecord(item) || !isRecord(item.project) || typeof item.project.id !== "string") {
            throw new LoadFailed("other");
        }
        const project: string = item.project.id;
        if (byName) {
            const value: IterationValue | null = iterationOf(item.fieldValueByName, source, project);
            if (value) {
                out.push(value);
            }
            continue;
        }
        const values: unknown = item.fieldValues;
        if (!isRecord(values) || !isRecord(values.pageInfo) || values.pageInfo.hasNextPage !== false || !Array.isArray(values.nodes)) {
            throw new LoadFailed("other");
        }
        for (const v of values.nodes) {
            const value: IterationValue | null = iterationOf(v, source, project);
            if (value) {
                out.push(value);
            }
        }
    }
    return out;
}

// Reads the sprint values of the query issues only, all batches at once, and returns the issues
// with them. Any failed batch, or an answer that reports errors, fails the step (G13).
export async function loadSprintValues(gateway: GitHubGateway, issues: LiveIssue[], source: SyncSource): Promise<SprintValuesLoad> {
    const ids: string[] = issues.filter((i) => i.inQuery).map((i) => i.id);
    const batches: string[][] = [];
    for (let at = 0; at < ids.length; at += SPRINT_BATCH) {
        batches.push(ids.slice(at, at + SPRINT_BATCH));
    }
    const byName: boolean = source.fieldName !== undefined && source.fieldName !== "";
    const query: string = byName ? BY_NAME : ALL_VALUES;
    const done: () => number = span("sprint values");
    const requestMs: number[] = [];
    try {
        const answers = await Promise.all(
            batches.map(async (batch, i) => {
                const request: () => number = span(`sprint values batch ${i + 1}`);
                const answer = await graphql(gateway, query, byName ? { ids: batch, field: source.fieldName } : { ids: batch });
                requestMs[i] = request();
                return answer;
            }),
        );
        const values: Map<string, IterationValue[]> = new Map();
        answers.forEach(({ data }, i) => {
            const batch: string[] = batches[i]!;
            if (!Array.isArray(data.nodes) || data.nodes.length !== batch.length) {
                throw new LoadFailed("other");
            }
            data.nodes.forEach((node: unknown, at: number) => values.set(batch[at]!, readValues(node, batch[at]!, source, byName)));
        });
        logTiming("sprint values", {
            read: byName ? "by name" : "all values",
            totalMs: done(),
            requests: batches.length,
            requestMs,
            queryIssues: ids.length,
        });
        return { ok: true, issues: issues.map((i) => (values.has(i.id) ? { ...i, iterations: values.get(i.id)! } : i)) };
    } catch (error) {
        const cause: BacklogCause = error instanceof LoadFailed ? error.cause : "other";
        logTiming("sprint values failed", { cause, totalMs: done(), requests: batches.length, queryIssues: ids.length });
        return { ok: false, cause };
    }
}
