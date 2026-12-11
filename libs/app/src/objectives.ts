// The objective writes (epic #263, stories #266 and #267, D1, D3, D4, D5, D9, D11). Raiden's backend
// keeps each sprint's objectives as one ordered list and applies one change at a time: add, change
// text, remove or move. It keeps the repository's objective limit too. Nothing is written to GitHub.
import type { GitHubResult } from "@raiden/shared";
import type { GitHubGateway } from "./gateway.ts";
import type { Repo } from "./repo.tsx";
import { isRecord } from "./backlogload.ts";
import { GOAL_CAP, normalizeGoal } from "./goals.ts";

export const OBJECTIVE_PATH: string = "/grooming/objective";
export const LIMIT_PATH: string = "/grooming/limit";
// What a repository allows with no saved limit, and the highest limit it may set (D5).
export const DEFAULT_OBJECTIVE_LIMIT: number = 3;
export const MAX_OBJECTIVE_LIMIT: number = 50;
// An objective follows the sprint goal's text rules.
export const OBJECTIVE_CAP: number = GOAL_CAP;
export const normalizeObjective: (text: string) => string = normalizeGoal;

export interface Objective {
    id: string;
    text: string;
}

// One change the page sends. An add carries the identity the page chose (D4).
export type ObjectiveChange = { kind: "add"; id: string; text: string } | { kind: "text"; id: string; text: string } | { kind: "remove"; id: string }
    // A move names the place the objective now sits: "top", or the objective it sits directly below (D3).
    | { kind: "move"; id: string; after: string };

export type ObjectiveCause = "not-allowed" | "backend-unavailable" | "limit" | "gone" | "busy" | "other";
export type ObjectiveSave = { ok: true; objectives: Objective[] } | { ok: false; cause: ObjectiveCause };

export const OBJECTIVE_CAUSE_TEXT: Record<ObjectiveCause, string> = {
    "not-allowed": "You are not allowed to edit this repository's objectives.",
    "backend-unavailable": "Raiden's backend is unavailable.",
    limit: "This sprint holds the most objectives the repository allows.",
    gone: "A teammate removed this objective. Enter it again as a new one.",
    busy: "Teammates are saving at the same moment.",
    other: "Something went wrong.",
};

const str = (v: unknown): v is string => typeof v === "string";

// The objectives of an answer, or null when any entry is unreadable.
export function readObjectives(v: unknown): Objective[] | null {
    if (!Array.isArray(v)) {
        return null;
    }
    const out: Objective[] = [];
    for (const o of v) {
        if (!isRecord(o) || !str(o.id) || !str(o.text)) {
            return null;
        }
        out.push({ id: o.id, text: o.text });
    }
    return out;
}

function causeOf(result: GitHubResult & { ok: false }): ObjectiveCause {
    switch (result.reason) {
        case "objective-limit":
            return "limit";
        case "unknown-objective":
            return "gone";
        case "objectives-busy":
            return "busy";
        default:
            break;
    }
    switch (result.kind) {
        case "permission":
            return "not-allowed";
        case "network":
            return "backend-unavailable";
        default:
            return "other";
    }
}

// A random identity, unique within a sprint's list in practice (D4).
export function newObjectiveId(): string {
    const bytes = new Uint8Array(new ArrayBuffer(12));
    if (globalThis.crypto?.getRandomValues) {
        globalThis.crypto.getRandomValues(bytes);
    } else {
        for (let i = 0; i < bytes.length; i++) {
            bytes[i] = Math.floor(Math.random() * 256);
        }
    }
    return "o" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

// Sends one change. The repository and sprint are fixed when the write starts, so it lands where it
// was typed.
export async function saveObjective(gateway: GitHubGateway, repo: Repo, sprint: string, change: ObjectiveChange): Promise<ObjectiveSave> {
    const body = { owner: repo.owner, name: repo.name, sprint, change: change.kind, id: change.id, ...(change.kind === "add" || change.kind === "text" ? { text: change.text } : {}), ...(change.kind === "move" ? { after: change.after } : {}) };
    let result: GitHubResult;
    try {
        result = await gateway.request({ to: "backend", path: OBJECTIVE_PATH, method: "POST", body });
    } catch {
        return { ok: false, cause: "backend-unavailable" };
    }
    if (!result.ok) {
        return { ok: false, cause: causeOf(result) };
    }
    const answer: unknown = result.body;
    const objectives: Objective[] | null = isRecord(answer) ? readObjectives(answer.objectives) : null;
    return objectives === null ? { ok: false, cause: "other" } : { ok: true, objectives };
}

export type LimitSave = { ok: true; limit: number } | { ok: false; cause: ObjectiveCause };

export async function saveLimit(gateway: GitHubGateway, repo: Repo, limit: number): Promise<LimitSave> {
    let result: GitHubResult;
    try {
        result = await gateway.request({ to: "backend", path: LIMIT_PATH, method: "POST", body: { owner: repo.owner, name: repo.name, limit } });
    } catch {
        return { ok: false, cause: "backend-unavailable" };
    }
    return result.ok ? { ok: true, limit } : { ok: false, cause: causeOf(result) };
}

// One row of the objective list on a card: the identity, the text the store holds (null for a row
// whose add is not saved yet) and the text in the field.
export interface ObjectiveRow {
    id: string;
    saved: string | null;
    draft: string;
}

export const rowsOf = (list: Objective[]): ObjectiveRow[] => list.map((o) => ({ id: o.id, saved: o.text, draft: o.text }));

// The rows after the saved list was shown (D7, G25): saved rows in the saved order, each keeping
// text typed but not saved, then the rows whose add is still waiting. A row the list no longer
// holds is dropped.
export function adoptSaved(rows: ObjectiveRow[], list: Objective[]): ObjectiveRow[] {
    const was: Map<string, ObjectiveRow> = new Map(rows.map((r) => [r.id, r]));
    const out: ObjectiveRow[] = list.map((o) => {
        const row: ObjectiveRow | undefined = was.get(o.id);
        return { id: o.id, saved: o.text, draft: row !== undefined && row.draft !== row.saved ? row.draft : o.text };
    });
    const kept: Set<string> = new Set(list.map((o) => o.id));
    return [...out, ...rows.filter((r) => r.saved === null && !kept.has(r.id))];
}

// Rank changes (D9). A drag and a key both end in one move: the new order, and the place it names.

// The place an objective holds in an order: "top", or the objective directly above it.
export function placeAfter(ids: string[], id: string): string {
    const at: number = ids.indexOf(id);
    return at <= 0 ? "top" : ids[at - 1]!;
}

// The order after `id` is dropped before or after `target`.
export function slotOf(ids: string[], id: string, target: string, side: "before" | "after"): string[] {
    const rest: string[] = ids.filter((x: string) => x !== id);
    const at: number = rest.indexOf(target);
    if (at < 0 || id === target) {
        return ids;
    }
    rest.splice(side === "before" ? at : at + 1, 0, id);
    return rest;
}

// The rows after a move to `after`, as the server applies it. A neighbour that is not there leaves
// the rows as they are.
export function moveBelow<T extends { id: string }>(rows: T[], id: string, after: string): T[] {
    const row: T | undefined = rows.find((r: T) => r.id === id);
    const rest: T[] = rows.filter((r: T) => r.id !== id);
    const at: number = after === "top" ? 0 : rest.findIndex((r: T) => r.id === after) + 1;
    if (row === undefined || (at === 0 && after !== "top")) {
        return rows;
    }
    rest.splice(at, 0, row);
    return rest;
}

// The rows in the order of a saved list, with rows whose add is not saved yet after them.
export function inSavedOrder(rows: ObjectiveRow[], savedIds: string[]): ObjectiveRow[] {
    const rank = (r: ObjectiveRow): number => (savedIds.includes(r.id) ? savedIds.indexOf(r.id) : savedIds.length);
    return [...rows].sort((a: ObjectiveRow, b: ObjectiveRow) => rank(a) - rank(b));
}
