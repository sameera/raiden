// The milestone create (story #216, D3, D9). Raiden's backend creates the GitHub milestone as the
// lead. The page never writes to GitHub itself.
import type { GitHubResult } from "@raiden/shared";
import type { GitHubGateway } from "./gateway.ts";
import type { Repo } from "./repo.tsx";
import { readMilestone, type Milestone } from "./groomingsync.ts";
import { calendarDay } from "./sprints.ts";

export const MILESTONE_PATH: string = "/grooming/milestone";

// What the milestone form holds. `due` is a calendar date, "YYYY-MM-DD", or "".
export interface MilestoneInput {
    title: string;
    due: string;
    description: string;
}

export type MilestoneField = keyof MilestoneInput;
export interface MilestoneProblem {
    field: MilestoneField;
    message: string;
}

// The form's checks, in field order. Null means the input may be sent.
export function checkMilestone(input: MilestoneInput): MilestoneProblem | null {
    if (input.title.trim() === "") {
        return { field: "title", message: "Enter a title for the milestone." };
    }
    if (input.due !== "" && !calendarDay(input.due)) {
        return { field: "due", message: "Enter a full due date, or leave it empty." };
    }
    return null;
}

export type MilestoneCause = "not-allowed" | "title-taken" | "write-refused" | "backend-unavailable" | "other";
// A null milestone: GitHub accepted the create, and the next sync brings the record.
export type MilestoneSave = { ok: true; milestone: Milestone | null } | { ok: false; cause: MilestoneCause };

function causeOf(result: GitHubResult & { ok: false }): MilestoneCause {
    if (result.reason === "title-taken") {
        return "title-taken";
    }
    if (result.reason === "milestone-write-refused") {
        return "write-refused";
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

// Sends one milestone create. The repository is fixed when the write starts, so it lands where it
// was typed.
export async function createMilestone(gateway: GitHubGateway, repo: Repo, input: MilestoneInput): Promise<MilestoneSave> {
    let result: GitHubResult;
    try {
        result = await gateway.request({
            to: "backend",
            path: MILESTONE_PATH,
            method: "POST",
            body: { owner: repo.owner, name: repo.name, title: input.title, due: input.due, description: input.description },
        });
    } catch {
        return { ok: false, cause: "backend-unavailable" };
    }
    return result.ok ? { ok: true, milestone: readMilestone(result.body) } : { ok: false, cause: causeOf(result) };
}

export const MILESTONE_CAUSE_TEXT: Record<MilestoneCause, string> = {
    "not-allowed": "You are not allowed to create milestones in this repository.",
    "title-taken": "A milestone with this title already exists. Enter another title.",
    "write-refused": "GitHub refused to create the milestone. Your team may need to grant Raiden permission to write issues, or you may lack write access.",
    "backend-unavailable": "Raiden's backend is unavailable.",
    other: "Something went wrong.",
};
