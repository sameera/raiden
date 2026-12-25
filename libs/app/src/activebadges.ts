// The status badge of an issue or epic on the Active Sprint page (epic #363, story #386, D11). The
// rules run in order and the first that fits wins.
import type { LiveIssue } from "./backlogload.ts";

export type Badge = "To do" | "Needs design" | "In progress" | "In review" | "Done";

// A pull request GitHub lists as closing the issue.
export interface ClosingPull {
    state: string;
    draft: boolean;
}

export function badgeOf(issue: Pick<LiveIssue, "state" | "labels">, pulls: ClosingPull[]): Badge {
    if (issue.state === "CLOSED") {
        return "Done";
    }
    const open: ClosingPull[] = pulls.filter((p) => p.state === "OPEN");
    if (open.some((p) => !p.draft)) {
        return "In review";
    }
    const labels: Set<string> = new Set((issue.labels ?? []).map((l) => l.toLowerCase()));
    if (labels.has("in-progress") || open.length > 0) {
        return "In progress";
    }
    return labels.has("needs-design") ? "Needs design" : "To do";
}
