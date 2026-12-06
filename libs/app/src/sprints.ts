// The sprint write (stories #122 and #123, D1, D2, D6, D7; epic #214, D4). For a create, Raiden's
// backend adds an iteration to the linked project as the lead, or with no linked project that
// supplies sprints makes a sprint in its own store. An edit changes a Raiden sprint's name and
// dates. The page never writes to GitHub itself.
import type { GitHubResult } from "@raiden/shared";
import type { GitHubGateway } from "./gateway.ts";
import type { Repo } from "./repo.tsx";
import { readSprint, type Sprint } from "./groomingsync.ts";

export const SPRINT_PATH: string = "/grooming/sprint";
// The longest sprint name Raiden accepts, in characters. The backend enforces it too (D6, G15).
export const SPRINT_NAME_CAP: number = 100;

// What the sprint form holds: the name and two calendar dates, "YYYY-MM-DD".
export interface SprintInput {
    name: string;
    start: string;
    end: string;
}

export type SprintField = keyof SprintInput;
export interface SprintProblem {
    field: SprintField;
    message: string;
}

// A sprint name is one line: line breaks become spaces and the ends are trimmed (D6).
export function normalizeSprintName(raw: string): string {
    return raw.replace(/[\r\n]+/g, " ").trim();
}

export function calendarDay(v: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) {
        return false;
    }
    const t: number = Date.parse(`${v}T00:00:00Z`);
    return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v;
}

// The form's checks, in field order. The first failing field is named; null means the input may be
// sent. A one-day sprint, where the end equals the start, passes (D6, G14).
export function checkSprint(input: SprintInput): SprintProblem | null {
    const name: string = normalizeSprintName(input.name);
    if (name === "") {
        return { field: "name", message: "Enter a name for the sprint." };
    }
    if (Array.from(name).length > SPRINT_NAME_CAP) {
        return { field: "name", message: `The name can be at most ${SPRINT_NAME_CAP} characters.` };
    }
    if (!calendarDay(input.start)) {
        return { field: "start", message: "Enter a start date." };
    }
    if (!calendarDay(input.end)) {
        return { field: "end", message: "Enter an end date." };
    }
    if (input.end < input.start) {
        return { field: "end", message: "The end date must be on or after the start date." };
    }
    return null;
}

export type SprintCause = "not-allowed" | "linked-project" | "write-refused" | "iterations-changed" | "backend-unavailable" | "other";
export type SprintSave = { ok: true; sprint: Sprint } | { ok: false; cause: SprintCause };

function causeOf(result: GitHubResult & { ok: false }): SprintCause {
    if (result.reason === "project-write-refused") {
        return "write-refused";
    }
    if (result.reason === "iterations-changed") {
        return "iterations-changed";
    }
    switch (result.kind) {
        case "permission":
            return "not-allowed";
        case "network":
            return "backend-unavailable";
        default:
            return result.reason === "linked-project" ? "linked-project" : "other";
    }
}

// Sends one sprint write and returns the saved record. With an identity it edits that Raiden
// sprint, which keeps the identity, so its goal and issues stay with it (D2). The repository is
// fixed when the write starts, so it lands where it was typed.
export async function saveSprint(gateway: GitHubGateway, repo: Repo, input: SprintInput, id?: string): Promise<SprintSave> {
    let result: GitHubResult;
    try {
        result = await gateway.request({
            to: "backend",
            path: SPRINT_PATH,
            method: "POST",
            body: {
                owner: repo.owner,
                name: repo.name,
                ...(id === undefined ? {} : { id }),
                title: normalizeSprintName(input.name),
                start: input.start,
                end: input.end,
            },
        });
    } catch {
        return { ok: false, cause: "backend-unavailable" };
    }
    if (!result.ok) {
        return { ok: false, cause: causeOf(result) };
    }
    const sprint: Sprint | null = readSprint(result.body);
    return sprint === null ? { ok: false, cause: "other" } : { ok: true, sprint };
}

export const SPRINT_CAUSE_TEXT: Record<SprintCause, string> = {
    "not-allowed": "You are not allowed to change this repository's sprints.",
    "linked-project": "A linked GitHub project now supplies this repository's sprints. Reload Grooming.",
    "write-refused": "GitHub refused to add the iteration. Your team may need to grant Raiden permission to change project items, or you may lack write access to the project.",
    "iterations-changed": "GitHub did not keep every earlier iteration unchanged. Check the project's iterations in GitHub and fix them there. The new sprint may already exist, so check before saving again.",
    "backend-unavailable": "Raiden's backend is unavailable.",
    other: "Something went wrong.",
};
