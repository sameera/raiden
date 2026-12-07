// The move write (story #114, D2, D6). The page sends only the repository, the issue's identity
// and the target: a sprint's identity, or null for no sprint (the side sheet) (G29). Raiden's
// backend decides what is written: the issue's iteration in the linked project, or a sprint in
// its own store (epic #149, D1-D4).
import { useMemo, useRef, useState } from "preact/hooks";
import type { GitHubResult } from "@raiden/shared";
import type { GitHubGateway } from "./gateway.ts";
import type { Repo } from "./repo.tsx";
import { createLimiter, dropNotice, type DropFailure, type Limiter } from "./subtree.ts";

export const MOVE_PATH: string = "/grooming/move";
// The private data a Raiden row drag carries. It is the only thing a drop accepts (D8, G6).
export const MOVE_MARKER: string = "application/x-raiden-row";

export type MoveCause = "not-allowed" | "sprint-gone" | "project-refused" | "backend-unavailable" | "other";
// `github` is the issue's sprint in GitHub after the write, present only when GitHub was written
// (epic #149, D6).
export type MoveSave = { ok: true; github?: string | null } | { ok: false; cause: MoveCause };

function causeOf(result: GitHubResult & { ok: false }): MoveCause {
    if (result.reason === "unknown-sprint") {
        return "sprint-gone";
    }
    // GitHub refused the project write: one fixed cause, never GitHub's text (epic #149, D5).
    if (result.reason === "project-write-refused") {
        return "project-refused";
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

// Saves `sprint` as the issue's sprint in Raiden, or the no-sprint mark when it is null. The
// repository and issue are fixed when the write starts, so it lands where it was made (G23).
export async function saveMove(gateway: GitHubGateway, repo: Repo, issue: string, sprint: string | null): Promise<MoveSave> {
    let result: GitHubResult;
    try {
        result = await gateway.request({ to: "backend", path: MOVE_PATH, method: "POST", body: { owner: repo.owner, name: repo.name, issue, sprint } });
    } catch {
        return { ok: false, cause: "backend-unavailable" };
    }
    if (!result.ok) {
        return { ok: false, cause: causeOf(result) };
    }
    const body: unknown = result.body;
    if (typeof body === "object" && body !== null && "github" in body) {
        const github: unknown = (body as { github: unknown }).github;
        if (github === null || typeof github === "string") {
            return { ok: true, github };
        }
    }
    return { ok: true };
}

export const MOVE_CAUSE_TEXT: Record<MoveCause, string> = {
    "not-allowed": "You are not allowed to move this repository's issues.",
    "sprint-gone": "That sprint no longer exists.",
    "project-refused": "Ask your team to grant Raiden permission to change project items, or ask for write access to the project.",
    "backend-unavailable": "Raiden's backend is unavailable.",
    other: "Something went wrong.",
};

// Whether a drag carries only Raiden's row marker: no text, files or link (G6).
export function onlyMarker(dt: DataTransfer | null | undefined): boolean {
    const types: string[] = Array.from((dt?.types ?? []) as ArrayLike<string>);
    return types.length === 1 && types[0] === MOVE_MARKER;
}

// One page load's moves: per row, the last band Raiden confirmed and the band the lead last put
// it in, and at most one write pending with the newest waiting target (D6). A write counts as
// pending from the moment it waits for the save limit (epic #143, G25).
interface MoveBook {
    saved: Map<string, string | null>;
    targets: Map<string, string | null>;
    inFlight: Set<string>;
    queued: Map<string, { to: string | null; drop: Drop }>;
}

// One drop or keyboard move: the failures its saves collect for the drop notice (D5).
interface Drop {
    failures: DropFailure[];
}

// The most saves the page runs at once (epic #143, D3, G8).
export const SAVE_LIMIT: number = 4;

export interface Moves {
    // Each query issue's shown band, with the lead's moves applied.
    bands: Map<string, string | null>;
    // Moves the row to the band, shows it there at once and saves it. False when nothing moved.
    move: (id: string, to: string | null) => boolean;
    // Moves every listed row to the band as one drop. Rows already there are not saved. Returns
    // the rows whose band changed (epic #143, D2, D7).
    moveAll: (ids: string[], to: string | null) => string[];
    // The announced status: the moves still saving, else the last drop's failures, else null.
    notice: string | null;
    dismissError: () => void;
    saving: boolean;
}

interface MovesArgs {
    gateway: GitHubGateway;
    repo: Repo | null;
    // The repository and person the page shows; a change starts a fresh book.
    pageKey: string;
    // Each query issue's band as loaded, with any record the page added since (a created sprint or
    // milestone). It can change without a new load, and the book then keeps its moves.
    loaded: Map<string, string | null>;
    // A change here starts a fresh book; `loaded` changing does not. The page keeps the book across a
    // refresh behind cached bands, so its moves stay on top of the fresh answer.
    loadKey: readonly unknown[];
    mayEdit: boolean;
    // The issue's number, for the failure message.
    numberOf: (id: string) => number | null;
    // Hears a row going back to its saved band after a failed save.
    onRollback?: (id: string) => void;
    // Hears the issue's GitHub sprint after a confirmed GitHub write, with the page key the move
    // was made under (epic #149, D6).
    onGitHub?: (pageKey: string, id: string, sprint: string | null) => void;
    // Hears every confirmed save, also one that lands after the page changed: the band Raiden saved
    // and the GitHub sprint when GitHub was written too.
    onSaved?: (id: string, band: string | null, github?: string | null) => void;
}

export function useMoves({ gateway, repo, pageKey, loaded, loadKey, mayEdit, numberOf, onRollback, onGitHub, onSaved }: MovesArgs): Moves {
    // Keyed on the load, not on `loaded`: a created record rebuilds `loaded` and must keep the moves.
    const book: MoveBook = useMemo(() => ({ saved: new Map(), targets: new Map(), inFlight: new Set(), queued: new Map() }), [pageKey, ...loadKey]);
    const current = useRef<MoveBook>(book);
    current.current = book;
    // The save limit holds across books, so a page change never lets more than four run (G8).
    const limiter = useRef<Limiter>(createLimiter(SAVE_LIMIT));
    const [version, setVersion] = useState<number>(0);
    const [failure, setFailure] = useState<{ book: MoveBook; drop: Drop; failures: DropFailure[] } | null>(null);
    const bump = (): void => setVersion((v: number) => v + 1);
    const bands: Map<string, string | null> = useMemo(() => {
        const out: Map<string, string | null> = new Map(loaded);
        for (const layer of [book.saved, book.targets]) {
            for (const [id, band] of layer) {
                if (out.has(id)) {
                    out.set(id, band);
                }
            }
        }
        return out;
    }, [loaded, book, version]);

    // The repository is fixed when the move is made, so a waiting save still lands where the drop
    // was made, even after the page changed (G9, G23).
    const send = (at: Repo, id: string, to: string | null, drop: Drop): void => {
        const key: string = pageKey;
        book.inFlight.add(id);
        void limiter.current.run(() => saveMove(gateway, at, id, to)).then((result: MoveSave) => {
            book.inFlight.delete(id);
            const next: { to: string | null; drop: Drop } | undefined = book.queued.get(id);
            book.queued.delete(id);
            if (result.ok) {
                book.saved.set(id, to);
                onSaved?.(id, to, result.github);
                if (result.github !== undefined && current.current === book) {
                    onGitHub?.(key, id, result.github);
                }
                // A waiting save is sent even when the page changed since the drop (G9).
                if (next !== undefined && next.to !== to) {
                    send(at, id, next.to, next.drop);
                }
            }
            // A write for an earlier repository, person or load lands, but its result is not shown (G23).
            if (current.current !== book) {
                return;
            }
            if (result.ok) {
                bump();
                return;
            }
            // Drop any waiting target and go back to the last band Raiden saved (G21, G24).
            book.targets.delete(id);
            bump();
            onRollback?.(id);
            const failed: DropFailure = { number: numberOf(id), cause: result.cause };
            // Failures of one drop add up; a failure of a later drop replaces the notice (D5).
            setFailure((was) => (was !== null && was.book === book && was.drop === drop ? { ...was, failures: [...was.failures, failed] } : { book, drop, failures: [failed] }));
        });
    };

    // The band the row shows now: its newest target, else its saved band, else its loaded band.
    const shownOf = (id: string): string | null | undefined =>
        book.targets.has(id) ? book.targets.get(id) : book.saved.has(id) ? book.saved.get(id) : loaded.get(id);

    const moveAll = (ids: string[], to: string | null): string[] => {
        if (!mayEdit || !repo) {
            return [];
        }
        const at: Repo = repo;
        const drop: Drop = { failures: [] };
        const changed: string[] = ids.filter((id: string, i: number) => loaded.has(id) && shownOf(id) !== to && ids.indexOf(id) === i);
        for (const id of changed) {
            book.targets.set(id, to);
            if (book.inFlight.has(id)) {
                book.queued.set(id, { to, drop });
            } else {
                send(at, id, to, drop);
            }
        }
        if (changed.length > 0) {
            bump();
        }
        return changed;
    };

    const move = (id: string, to: string | null): boolean => moveAll([id], to).length > 0;

    const saving: number = book.inFlight.size;
    const notice: string | null =
        saving > 0
            ? `Saving ${saving} ${saving === 1 ? "move" : "moves"}…`
            : failure !== null && failure.book === book
              ? dropNotice(failure.failures)
              : null;
    return { bands, move, moveAll, notice, dismissError: () => setFailure(null), saving: saving > 0 };
}
