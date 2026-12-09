// The edit gate (epic #253, D5): every write is off while the page shows last-seen data, and on
// only for an editor once the fresh set has replaced it. A refresh that failed keeps the gate shut.
export type RefreshState = { status: "running" } | { status: "failed"; cause: string } | null;

export function editsOpen(mayEdit: boolean, refresh: RefreshState): boolean {
    return mayEdit && refresh === null;
}

// What an editor's move controls say while the gate is shut (D5, G11).
export const WAITING_NOTE: string = "Moves wait for the refresh from GitHub.";
