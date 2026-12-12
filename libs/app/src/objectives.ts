// The objective writes (epic #263, story #266, D3, D4, D5, D11). Raiden's backend applies one change
// to a sprint's saved objective list and answers with the list as saved. Nothing is written to GitHub.
import type { GitHubResult } from "@raiden/shared";
import type { GitHubGateway } from "./gateway.ts";
import type { Repo } from "./repo.tsx";
import { readObjective, type Objective } from "./groomingsync.ts";
import { sameOwner, type OwnerRecord } from "./ownermenu.ts";
import { CAUSE_TEXT, GOAL_CAP, normalizeGoal, type GoalCause } from "./goals.ts";

export const OBJECTIVE_PATH: string = "/grooming/objective";
export const LIMIT_PATH: string = "/grooming/limit";
// An objective follows the goal's text rules: one line of plain text, at most 200 characters.
export const OBJECTIVE_CAP: number = GOAL_CAP;
export const MIN_LIMIT: number = 1;
export const MAX_LIMIT: number = 50;

export const normalizeObjective: (text: string) => string = normalizeGoal;

// One change to a sprint's list. A move names the objective it now sits directly below, or "top" (D3, D9).
export const MOVE_TOP: string = "top";
export type ObjectiveChange =
    | { change: "add"; id: string; text: string; owner?: OwnerRecord }
    // An edit names new text, a new owner or no owner (null), or both; the backend leaves what it
    // does not name as saved (epic #265, D3).
    | { change: "edit"; id: string; text?: string; owner?: OwnerRecord | null }
    | { change: "remove"; id: string }
    | { change: "move"; id: string; after: string };

export type ObjectiveCause = GoalCause | "limit" | "gone" | "busy" | "owner-lost";
export type ObjectiveSave = { ok: true; items: Objective[] } | { ok: false; cause: ObjectiveCause };

export const OBJECTIVE_CAUSE_TEXT: Record<ObjectiveCause, string> = {
    ...CAUSE_TEXT,
    limit: "The sprint already holds the most objectives the repository allows.",
    gone: "A teammate removed this objective or sprint. Add it again.",
    busy: "A teammate saved at the same moment. Try again.",
    "owner-lost": "Raiden's backend did not keep the owner. Update the backend before the web view, then try again.",
};

function causeOf(result: GitHubResult & { ok: false }): ObjectiveCause {
    switch (result.kind) {
        case "permission":
            return "not-allowed";
        case "network":
            return "backend-unavailable";
        default: {
            const reason: unknown = (result as { reason?: unknown }).reason;
            return reason === "objective-limit" ? "limit" : reason === "unknown-objective" || reason === "unknown-sprint" ? "gone" : reason === "objectives-changed" ? "busy" : "other";
        }
    }
}

// A new objective's identity: random, and never changed (D4).
export function newObjectiveId(): string {
    const c: Crypto | undefined = globalThis.crypto;
    if (c?.randomUUID) {
        return c.randomUUID();
    }
    return Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 10)).join("-");
}

function readItems(body: unknown): Objective[] | null {
    const list: unknown = (body as { objectives?: unknown } | null)?.objectives;
    if (!Array.isArray(list)) {
        return null;
    }
    const out: Objective[] = [];
    for (const o of list) {
        if (typeof o?.id !== "string" || typeof o?.text !== "string") {
            return null;
        }
        out.push(readObjective(o));
    }
    return out;
}

// The request body. The repository's "owner" is already a field, so the objective's owner goes under
// its own name; null clears it, and a missing field leaves it as saved (D3).
function wireBody(repo: Repo, sprint: string, change: ObjectiveChange): Record<string, unknown> {
    const { owner, ...rest } = change as ObjectiveChange & { owner?: OwnerRecord | null };
    const body: Record<string, unknown> = { owner: repo.owner, name: repo.name, sprint, ...rest };
    if (owner !== undefined) {
        body.objectiveOwner = owner;
    }
    return body;
}

// Whether the saved list in an answer carries the owner the change sent (D4, G14).
export function keptOwner(change: ObjectiveChange, items: Objective[]): boolean {
    const sent: OwnerRecord | null | undefined = (change as { owner?: OwnerRecord | null }).owner;
    if (sent === undefined || sent === null || (change.change !== "add" && change.change !== "edit")) {
        return true;
    }
    const row: Objective | undefined = items.find((o: Objective) => o.id === change.id);
    // A row a teammate removed since is not an owner lost.
    return row === undefined || sameOwner(row.owner, sent);
}

// Sends one change. The repository and sprint are fixed when it starts, so it lands where it was typed.
export async function saveObjective(gateway: GitHubGateway, repo: Repo, sprint: string, change: ObjectiveChange): Promise<ObjectiveSave> {
    let result: GitHubResult;
    try {
        result = await gateway.request({
            to: "backend",
            path: OBJECTIVE_PATH,
            method: "POST",
            body: wireBody(repo, sprint, change),
        });
    } catch {
        return { ok: false, cause: "backend-unavailable" };
    }
    if (!result.ok) {
        return { ok: false, cause: causeOf(result) };
    }
    const items: Objective[] | null = readItems(result.body);
    if (items === null) {
        return { ok: false, cause: "other" };
    }
    return keptOwner(change, items) ? { ok: true, items } : { ok: false, cause: "owner-lost" };
}

// Saves the repository's objective limit (D11).
export async function saveObjectiveLimit(gateway: GitHubGateway, repo: Repo, limit: number): Promise<{ ok: true } | { ok: false; cause: GoalCause }> {
    let result: GitHubResult;
    try {
        result = await gateway.request({ to: "backend", path: LIMIT_PATH, method: "POST", body: { owner: repo.owner, name: repo.name, limit } });
    } catch {
        return { ok: false, cause: "backend-unavailable" };
    }
    if (result.ok) {
        return { ok: true };
    }
    return { ok: false, cause: result.kind === "permission" ? "not-allowed" : result.kind === "network" ? "backend-unavailable" : "other" };
}

// The list shown on a card: the saved rows with the text typed into them, then the adds still waiting.
// A row with typed text that is not saved yet keeps that text (G25).
export function shownRows(saved: Objective[], drafts: Record<string, string>, adds: Objective[]): Objective[] {
    const ids: Set<string> = new Set(saved.map((o: Objective) => o.id));
    return [...saved.map((o: Objective) => ({ ...o, text: drafts[o.id] ?? o.text })), ...adds.filter((a: Objective) => !ids.has(a.id)).map((a: Objective) => ({ ...a, text: drafts[a.id] ?? a.text }))];
}

// Whether the card still offers an empty row: only below the repository's limit (G36).
export function offersAddRow(rowCount: number, limit: number): boolean {
    return rowCount < limit;
}

// What a move to place `to` (0 is the top) sends: "top", or the objective that ends up directly
// above. A drag and a key step both go through here, so they save the same order (G15).
export function moveTarget(list: Objective[], id: string, to: number): string {
    const rest: Objective[] = list.filter((o: Objective) => o.id !== id);
    return to <= 0 ? MOVE_TOP : (rest[Math.min(to, rest.length) - 1]?.id ?? MOVE_TOP);
}

// The list after a move, as the server makes it (D3). A move of or after a missing objective changes nothing.
export function applyMove(list: Objective[], id: string, after: string): Objective[] {
    const moved: Objective | undefined = list.find((o: Objective) => o.id === id);
    if (moved === undefined || (after !== MOVE_TOP && !list.some((o: Objective) => o.id === after))) {
        return list;
    }
    const rest: Objective[] = list.filter((o: Objective) => o.id !== id);
    const place: number = after === MOVE_TOP ? 0 : rest.findIndex((o: Objective) => o.id === after) + 1;
    return [...rest.slice(0, place), moved, ...rest.slice(place)];
}
