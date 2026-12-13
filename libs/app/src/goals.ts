// The goal write (story #103, D5, D6, D7). Raiden's backend saves or clears one sprint's goal in
// its own store. Nothing is written to GitHub (G17).
import type { GitHubResult } from "@raiden/shared";
import type { GitHubGateway } from "./gateway.ts";
import type { Repo } from "./repo.tsx";

export const GOAL_PATH: string = "/grooming/goal";
// The longest goal Raiden accepts, in characters. The backend enforces it too (G7).
export const GOAL_CAP: number = 200;
// The goal a sprint gets when it holds several objectives and nobody wrote a goal.
export const MULTIPLE_OBJECTIVES_GOAL: string = "(Multiple objectives)";

export type GoalCause = "not-allowed" | "backend-unavailable" | "other";
// `text` is the goal as the store now holds it.
export type GoalSave = { ok: true; text: string } | { ok: false; cause: GoalCause };

// A goal is one line of plain text: line breaks become spaces, the ends are trimmed, and the text
// stops at the cap.
export function normalizeGoal(text: string): string {
    return Array.from(text.replace(/[\r\n]+/g, " ").trim()).slice(0, GOAL_CAP).join("").trim();
}

function causeOf(result: GitHubResult & { ok: false }): GoalCause {
    switch (result.kind) {
        case "permission":
            return "not-allowed";
        case "network":
            return "backend-unavailable";
        default:
            return "other";
    }
}

// Saves `text` as the sprint's goal, or clears it when the text is empty. The repository and sprint
// are fixed when the write starts, so it lands where it was typed (G12). With `ifEmpty` the backend
// keeps a goal the sprint already has, such as one a teammate saved since the last sync.
export async function saveGoal(gateway: GitHubGateway, repo: Repo, sprint: string, text: string, ifEmpty: boolean = false): Promise<GoalSave> {
    let result: GitHubResult;
    try {
        result = await gateway.request({ to: "backend", path: GOAL_PATH, method: "POST", body: { owner: repo.owner, name: repo.name, sprint, text, ...(ifEmpty ? { ifEmpty } : {}) } });
    } catch {
        return { ok: false, cause: "backend-unavailable" };
    }
    if (!result.ok) {
        return { ok: false, cause: causeOf(result) };
    }
    const saved: unknown = (result.body as { text?: unknown } | null | undefined)?.text;
    return { ok: true, text: ifEmpty && typeof saved === "string" ? saved : text };
}

export const CAUSE_TEXT: Record<GoalCause, string> = {
    "not-allowed": "You are not allowed to edit this repository's goals.",
    "backend-unavailable": "Raiden's backend is unavailable.",
    other: "Something went wrong.",
};
