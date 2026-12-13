// The switch to a Raiden Project (epic #291, story #292; D1, D2, D3). A lead of a personal
// repository asks Raiden's backend to keep the repository's sprints in Raiden only. The backend
// decides who may switch; the page uses the sync's answer only to decide whether to show the button.
import type { GitHubResult } from "@raiden/shared";
import type { GitHubGateway } from "./gateway.ts";
import type { Repo } from "./repo.tsx";
import type { SyncSource } from "./groomingsync.ts";

export const SWITCH_PATH: string = "/grooming/switch";

export type SwitchCause = "not-allowed" | "backend-unavailable" | "other";
export type SwitchResult = { ok: true } | { ok: false; cause: SwitchCause };

// One fixed message per cause. GitHub's own text never reaches the page (G8).
export const SWITCH_CAUSE_TEXT: Record<SwitchCause, string> = {
    "not-allowed": "Raiden could not switch this repository: only the owner of a personal repository can do this.",
    "backend-unavailable": "Raiden could not switch this repository: Raiden's backend is unavailable.",
    other: "Raiden could not switch this repository: something went wrong.",
};

function causeOf(result: GitHubResult & { ok: false }): SwitchCause {
    switch (result.kind) {
        case "permission":
            return "not-allowed";
        case "network":
            return "backend-unavailable";
        default:
            return "other";
    }
}

// Sends the switch request. The repository is fixed when the request starts.
export async function switchToRaiden(gateway: GitHubGateway, repo: Repo): Promise<SwitchResult> {
    let result: GitHubResult;
    try {
        result = await gateway.request({ to: "backend", path: SWITCH_PATH, method: "POST", body: { owner: repo.owner, name: repo.name } });
    } catch {
        return { ok: false, cause: "backend-unavailable" };
    }
    return result.ok ? { ok: true } : { ok: false, cause: causeOf(result) };
}

// What the page knows when it decides on the red banner.
export interface WarningFacts {
    source: SyncSource | null;
    ownerUser: boolean;
    onRaiden: boolean;
    // The person holds the maintain or admin role.
    mayEdit: boolean;
    // The repository has at least one sprint made in Raiden.
    hasRaidenSprint: boolean;
}

// "none": no banner. "warning": the banner without a button. "offer": the banner with its button.
// A personal repository's banner no longer waits for a first sprint (D3); an organization
// repository keeps the rule that it does (G30). A repository on a Raiden Project has no banner (G9).
export function warningKind(f: WarningFacts): "none" | "warning" | "offer" {
    if (f.source !== null || f.onRaiden || !(f.ownerUser || f.hasRaidenSprint)) {
        return "none";
    }
    return f.ownerUser && f.mayEdit ? "offer" : "warning";
}
