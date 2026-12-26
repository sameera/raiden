// The Grooming sync (D1, story #85). Raiden's backend reads the repository's milestones and
// sprints from GitHub as the signed-in lead, updates Raiden's records and returns them. The page
// sends only the repository's owner and name: no issue data goes to the backend (G7).
import type { GitHubResult } from "@raiden/shared";
import type { GitHubGateway } from "./gateway.ts";
import type { Repo } from "./repo.tsx";
import { isRecord } from "./backlogload.ts";
import { readOwner, type OwnerRecord } from "./ownermenu.ts";

export const SYNC_PATH: string = "/grooming/sync";
const NAME_PART: RegExp = /^[A-Za-z0-9_.-]+$/;

// A sprint record. `field` and `iteration` are GitHub's identities for a synced sprint, which the
// backlog matches each issue's iteration value against (D6).
export interface Sprint {
    id: string;
    field: string;
    iteration: string;
    name: string;
    // Calendar dates, "YYYY-MM-DD". `end` is the sprint's last day.
    start: string;
    end: string;
    // Synced from GitHub, or Raiden-owned.
    synced: boolean;
}

// One objective of a sprint: its identity, chosen by the page, and its text (epic #263, D4).
export interface Objective {
    id: string;
    text: string;
    // The objective's one owner, as saved when it was assigned (epic #265, D1). Missing when it has none.
    owner?: OwnerRecord;
}

// One objective of an answer, with its owner when it carries a well-formed one.
export function readObjective(i: { id: string; text: string; owner?: unknown }): Objective {
    const owner: OwnerRecord | undefined = readOwner(i.owner);
    return owner ? { id: i.id, text: i.text, owner } : { id: i.id, text: i.text };
}

// What a repository allows when it has saved no objective limit (epic #263, D5).
export const DEFAULT_OBJECTIVE_LIMIT: number = 3;

export interface Milestone {
    id: string;
    number: number;
    title: string;
    // GitHub's due moment, or null when the milestone has none.
    due: string | null;
    description: string;
    state: string;
    // The moment GitHub closed a closed milestone (epic #264, D3). Missing when it has none.
    closed?: string;
    synced: boolean;
}

export interface SyncSource {
    project: string;
    field: string;
    // The field's name as GitHub shows it now, when the backend sent one.
    fieldName?: string;
}

export type SyncCause = "signed-out" | "cannot-read" | "rate-limit" | "cannot-read-project" | "backend-unavailable" | "other";

export type SyncLoad =
    | {
          ok: true;
          source: SyncSource | null;
          // The project the backlog lists, as the backend named it, or null when it named none
          // (epic #206, D1). The page applies no project-choice rule of its own.
          backlogProject: string | null;
          sprints: Sprint[];
          milestones: Milestone[];
          // Saved sprint goals by sprint id, and whether the caller may edit them (story #103, D2, D3).
          goals: Record<string, string>;
          mayEdit: boolean;
          // A user account owns the repository, and it is on a Raiden Project (epic #291, story #292).
          ownerUser: boolean;
          onRaiden: boolean;
          // Every sprint's saved objectives in rank order, by sprint id, and the repository's
          // objective limit (epic #263, D10).
          objectives: Record<string, Objective[]>;
          objectiveLimit: number;
          // Saved sprint assignments by issue identity; null is the no-sprint mark (story #114, D3).
          assignments: Map<string, string | null>;
          // Saved band orders by band key: a Raiden sprint's id, or "" for no sprint (epic #149, D8).
          orders: Map<string, string[]>;
          // Each dragged sprint's saved milestone choice by sprint id: a milestone id, or null for
          // "no milestone". A sprint nobody has dragged has no entry (epic #311, D1).
          placements: Map<string, string | null>;
      }
    | { ok: false; cause: SyncCause };

// The cause a page names for a failed backend request.
export function causeOf(result: GitHubResult & { ok: false }): SyncCause {
    switch (result.kind) {
        case "sign-in-needed":
            return "signed-out";
        case "permission":
            return result.reason === "project-unreadable" ? "cannot-read-project" : "cannot-read";
        case "rate-limit":
            return "rate-limit";
        default:
            return "backend-unavailable";
    }
}

const str = (v: unknown): v is string => typeof v === "string";

export function readSprint(v: unknown): Sprint | null {
    if (!isRecord(v) || !str(v.id) || !str(v.name) || !str(v.start) || !str(v.end)) {
        return null;
    }
    return {
        id: v.id,
        field: str(v.field) ? v.field : "",
        iteration: str(v.iteration) ? v.iteration : "",
        name: v.name,
        start: v.start,
        end: v.end,
        synced: v.origin === "github",
    };
}

export function readMilestone(v: unknown): Milestone | null {
    if (!isRecord(v) || !str(v.id) || typeof v.number !== "number" || !str(v.title) || !str(v.state)) {
        return null;
    }
    if (v.due !== null && v.due !== undefined && v.due !== "" && !str(v.due)) {
        return null;
    }
    return {
        id: v.id,
        number: v.number,
        title: v.title,
        due: str(v.due) && v.due !== "" ? v.due : null,
        description: str(v.description) ? v.description : "",
        state: v.state,
        ...(str(v.closed) && v.closed !== "" ? { closed: v.closed } : {}),
        synced: v.origin === "github",
    };
}

// Runs one Grooming sync for the repository. Any unreadable part of the answer fails the sync.
export async function syncGrooming(gateway: GitHubGateway, repo: Repo): Promise<SyncLoad> {
    if (!NAME_PART.test(repo.owner) || !NAME_PART.test(repo.name)) {
        return { ok: false, cause: "other" };
    }
    let result: GitHubResult;
    try {
        result = await gateway.request({ to: "backend", path: SYNC_PATH, method: "POST", body: { owner: repo.owner, name: repo.name } });
    } catch {
        return { ok: false, cause: "backend-unavailable" };
    }
    if (!result.ok) {
        return { ok: false, cause: causeOf(result) };
    }
    const body: unknown = result.body;
    if (!isRecord(body) || !Array.isArray(body.sprints) || !Array.isArray(body.milestones)) {
        return { ok: false, cause: "other" };
    }
    let source: SyncSource | null = null;
    if (isRecord(body.source)) {
        if (!str(body.source.project) || !str(body.source.field)) {
            return { ok: false, cause: "other" };
        }
        const fieldName: unknown = body.source.fieldName;
        if (fieldName !== undefined && !str(fieldName)) {
            return { ok: false, cause: "other" };
        }
        source = { project: body.source.project, field: body.source.field, ...(fieldName ? { fieldName } : {}) };
    } else if (body.source !== null && body.source !== undefined) {
        return { ok: false, cause: "other" };
    }
    let backlogProject: string | null = null;
    if (str(body.backlogProject) && body.backlogProject !== "") {
        backlogProject = body.backlogProject;
    } else if (body.backlogProject !== null && body.backlogProject !== undefined) {
        return { ok: false, cause: "other" };
    }
    const sprints: (Sprint | null)[] = body.sprints.map(readSprint);
    const milestones: (Milestone | null)[] = body.milestones.map(readMilestone);
    if (sprints.includes(null) || milestones.includes(null)) {
        return { ok: false, cause: "other" };
    }
    const goals: Record<string, string> = {};
    if (body.goals !== undefined) {
        if (!Array.isArray(body.goals)) {
            return { ok: false, cause: "other" };
        }
        for (const g of body.goals) {
            if (!isRecord(g) || !str(g.sprint) || !str(g.text)) {
                return { ok: false, cause: "other" };
            }
            goals[g.sprint] = g.text;
        }
    }
    const objectives: Record<string, Objective[]> = {};
    if (body.objectives !== undefined) {
        if (!Array.isArray(body.objectives)) {
            return { ok: false, cause: "other" };
        }
        for (const o of body.objectives) {
            if (!isRecord(o) || !str(o.sprint) || !Array.isArray(o.items) || !o.items.every((i) => isRecord(i) && str(i.id) && str(i.text))) {
                return { ok: false, cause: "other" };
            }
            objectives[o.sprint] = (o.items as Objective[]).map(readObjective);
        }
    }
    let objectiveLimit: number = DEFAULT_OBJECTIVE_LIMIT;
    if (body.objectiveLimit !== undefined) {
        if (typeof body.objectiveLimit !== "number" || !Number.isInteger(body.objectiveLimit) || body.objectiveLimit < 1 || body.objectiveLimit > 50) {
            return { ok: false, cause: "other" };
        }
        objectiveLimit = body.objectiveLimit;
    }
    const assignments: Map<string, string | null> = new Map();
    if (body.assignments !== undefined) {
        if (!Array.isArray(body.assignments)) {
            return { ok: false, cause: "other" };
        }
        for (const a of body.assignments) {
            if (!isRecord(a) || !str(a.issue) || (a.sprint !== null && !str(a.sprint))) {
                return { ok: false, cause: "other" };
            }
            assignments.set(a.issue, a.sprint);
        }
    }
    const orders: Map<string, string[]> = new Map();
    if (body.orders !== undefined) {
        if (!Array.isArray(body.orders)) {
            return { ok: false, cause: "other" };
        }
        for (const o of body.orders) {
            if (!isRecord(o) || (o.band !== null && !str(o.band)) || !Array.isArray(o.issues) || !o.issues.every(str)) {
                return { ok: false, cause: "other" };
            }
            orders.set(o.band === null ? "" : (o.band as string), o.issues as string[]);
        }
    }
    const placements: Map<string, string | null> = new Map();
    if (body.placements !== undefined) {
        if (!Array.isArray(body.placements)) {
            return { ok: false, cause: "other" };
        }
        for (const p of body.placements) {
            if (!isRecord(p) || !str(p.sprint) || (p.milestone !== null && !str(p.milestone))) {
                return { ok: false, cause: "other" };
            }
            placements.set(p.sprint, p.milestone);
        }
    }
    return {
        ok: true,
        source,
        backlogProject,
        assignments,
        orders,
        placements,
        sprints: sprints as Sprint[],
        milestones: milestones as Milestone[],
        goals,
        objectives,
        objectiveLimit,
        mayEdit: body.mayEdit === true,
        ownerUser: body.ownerUser === true,
        onRaiden: body.onRaiden === true,
    };
}
