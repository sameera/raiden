// The move write (story #114, D2, D6). The page sends only the repository, the issue's identity
// and the target: a sprint's identity, or null for no sprint (the side sheet) (G29). Raiden's
// backend decides what is written: the issue's iteration in the linked project, or a sprint in
// its own store (epic #149, D1-D4).
import { useLayoutEffect, useMemo, useState } from "preact/hooks";
import type { GitHubResult } from "@raiden/shared";
import type { GitHubGateway } from "./gateway.ts";
import type { Repo } from "./repo.tsx";
import { dropNotice, type DropFailure } from "./subtree.ts";
import { SAVE_LIMIT, type ChildStore, type FollowFound, type Follower, type Giving } from "./childmoves.ts";

export { SAVE_LIMIT };

export const MOVE_PATH: string = "/grooming/move";
// The private data a Raiden row drag carries. It is the only thing a drop accepts (D8, G6).
export const MOVE_MARKER: string = "application/x-raiden-row";

export type MoveCause = "not-allowed" | "sprint-gone" | "project-refused" | "backend-unavailable" | "rate-limit" | "unknown-issue" | "foreign" | "other";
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
    // The backend does not accept the issue (epic #373, D8).
    if (result.reason === "unknown-issue") {
        return "unknown-issue";
    }
    switch (result.kind) {
        case "permission":
            return "not-allowed";
        case "network":
            return "backend-unavailable";
        case "rate-limit":
            return "rate-limit";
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
    "rate-limit": "GitHub's rate limit was reached.",
    "unknown-issue": "Something went wrong.",
    foreign: "It is in another repository and not in the linked project.",
    other: "Something went wrong.",
};

// Whether a drag carries only Raiden's row marker: no text, files or link (G6).
export function onlyMarker(dt: DataTransfer | null | undefined): boolean {
    const types: string[] = Array.from((dt?.types ?? []) as ArrayLike<string>);
    return types.length === 1 && types[0] === MOVE_MARKER;
}

// The moves of one repository and person: per row, the last band Raiden confirmed and the band the lead last put
// it in, and at most one write pending with the newest waiting target (D6). A write counts as
// pending from the moment it waits for the save limit (epic #143, G25).
// It outlives a visit to another page (epic #373, G13).
export interface MoveBook {
    saved: Map<string, string | null>;
    targets: Map<string, string | null>;
    inFlight: Set<string>;
    queued: Map<string, Save>;
    // The child searches still running (epic #373, D10).
    checking: number;
    // What the moves made since the book was last idle left behind, and the one the page shows.
    left: LeftBehind;
    shown: LeftBehind | null;
    // The page showing the book, told of each change.
    listeners: Set<() => void>;
}

// What moves left behind. Moves that overlap share one, so no failure of theirs is lost while the
// status line still hides the notice (epic #373, D9, G11).
interface LeftBehind {
    failures: DropFailure[];
    incomplete: boolean;
}

// One drop or keyboard move. Its saves collect their failures for one drop notice (D5).
interface Drop {
    // Its place among the moves and the sprints the lead gave (epic #373, D6).
    seq: number;
    left: LeftBehind;
}

// A child the backlog did not load, as the notice names it (epic #373, D9). `still` says the person
// who moved is still there (G16).
interface Child {
    number: number;
    // "owner/name" of its own repository.
    repo: string;
    still: () => boolean;
}

interface Save {
    to: string | null;
    drop: Drop;
    child?: Child;
    // What the page remembers of it, until the save ends.
    giving: Giving;
}

// Finds the followers below the moved issues that the page may not list (epic #373, D4).
export type ChildSearch = (seq: number, alive: () => boolean) => Promise<FollowFound>;

const ownRepo = (at: Repo): string => `${at.owner}/${at.name}`.toLowerCase();

const nothingLeft = (): LeftBehind => ({ failures: [], incomplete: false });

const idle = (book: MoveBook): boolean => book.inFlight.size === 0 && book.checking === 0;

// The repository and person a book of moves belongs to.
export const moveKey = (login: string, repo: Repo | null): string => JSON.stringify([login, repo?.owner, repo?.name]);

// The held book of this repository and person, or a fresh one. On a return the load already holds
// the confirmed moves that are still newer than it, so only the moves still saving stay on top.
function openBook(store: ChildStore, key: string): MoveBook {
    if (store.held?.key === key) {
        const { book } = store.held;
        book.saved.clear();
        for (const id of [...book.targets.keys()].filter((x: string) => !book.inFlight.has(x))) {
            book.targets.delete(id);
        }
        return book;
    }
    const book: MoveBook = { saved: new Map(), targets: new Map(), inFlight: new Set(), queued: new Map(), checking: 0, left: nothingLeft(), shown: null, listeners: new Set() };
    store.held = { key, book };
    return book;
}

// Lets go of the book of another repository: its saves go on, but their results are not shown (D10).
export function leaveMoves(store: ChildStore, key: string): void {
    if (store.held?.key !== key) {
        store.held = null;
    }
}

export interface Moves {
    // Each query issue's shown band, with the lead's moves applied.
    bands: Map<string, string | null>;
    // Moves the row to the band, shows it there at once and saves it. False when nothing moved.
    move: (id: string, to: string | null) => boolean;
    // Moves every listed row to the band as one drop. Rows already there are not saved. Returns
    // the rows whose band changed (epic #143, D2, D7). With a search, the children it finds are
    // saved after the rows (epic #373, D5).
    moveAll: (ids: string[], to: string | null, search?: ChildSearch) => string[];
    // The announced status: the moves still saving, else the last drop's failures, else null.
    notice: string | null;
    dismissError: () => void;
    saving: boolean;
}

interface MovesArgs {
    gateway: GitHubGateway;
    repo: Repo | null;
    // The repository and person the page shows (moveKey); a change starts a fresh book.
    pageKey: string;
    // Each query issue's band as loaded, with any record the page added since (a created sprint or
    // milestone). It can change without a new load, and the book then keeps its moves.
    loaded: Map<string, string | null>;
    // A change here keeps only the moves still saving; `loaded` changing keeps every move. The page keeps the book across a
    // refresh behind cached bands, so its moves stay on top of the fresh answer.
    loadKey: readonly unknown[];
    mayEdit: boolean;
    // The save limit and what is remembered between moves (epic #373).
    store: ChildStore;
    // Watches the signed-in person from now on; the answer turns false once they leave (G16).
    watchPerson?: () => () => boolean;
    // The issue's number and its own repository ("owner/name"), for the failure message.
    issueOf: (id: string) => { number: number; repo: string } | null;
    // Hears a row going back to its saved band after a failed save.
    onRollback?: (id: string) => void;
    // Hears the issue's GitHub sprint after a confirmed GitHub write, with the page key the move
    // was made under (epic #149, D6).
    onGitHub?: (pageKey: string, id: string, sprint: string | null) => void;
    // Hears every confirmed save, also one that lands after the page changed: the band Raiden saved
    // and the GitHub sprint when GitHub was written too.
    onSaved?: (id: string, band: string | null, github?: string | null) => void;
}

export function useMoves({ gateway, repo, pageKey, loaded, loadKey, mayEdit, store, watchPerson, issueOf, onRollback, onGitHub, onSaved }: MovesArgs): Moves {
    // Keyed on the load, not on `loaded`: a created record rebuilds `loaded` and must keep the moves.
    const book: MoveBook = useMemo(() => openBook(store, pageKey), [store, pageKey, ...loadKey]);
    const isCurrent = (): boolean => store.held?.book === book;
    const [version, setVersion] = useState<number>(0);
    useLayoutEffect(() => {
        const listener = (): void => setVersion((v: number) => v + 1);
        book.listeners.add(listener);
        return () => void book.listeners.delete(listener);
    }, [book]);
    // The page that shows the book now may not be the one the move was made on.
    const bump = (): void => book.listeners.forEach((listener: () => void) => listener());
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

    // Failures of one drop and of the drops it overlaps add up; a failure of a drop made after they
    // ended replaces the notice (D5; epic #373, D9). An issue is named once for each cause.
    const report = ({ left }: Drop, failed: DropFailure | null, incomplete: boolean = false): void => {
        if (failed !== null && !left.failures.some((f: DropFailure) => f.number === failed.number && f.repo === failed.repo && f.cause === failed.cause)) {
            left.failures.push(failed);
        }
        left.incomplete ||= incomplete;
        book.shown = left;
        bump();
    };

    // The repository is fixed when the move is made, so a waiting save still lands where the drop
    // was made, even after the page changed (G9, G23). The limit holds across books and pages, so
    // no more than four saves run (G8).
    const send = (at: Repo, id: string, { to, drop, child, giving }: Save): void => {
        const key: string = pageKey;
        book.inFlight.add(id);
        // Null when the save is not sent: the person left, or the lead has since given the issue
        // another sprint (epic #373, G9, G16).
        const saving: Promise<MoveSave | null> = store.limiter.run(async () => {
            const newer: boolean = store.givenAfter(id, drop.seq) && (child !== undefined || store.entry(id)!.outside);
            return newer || (child && !child.still()) ? null : store.track(id, saveMove(gateway, at, id, to));
        });
        void saving.then((result: MoveSave | null) => {
            book.inFlight.delete(id);
            const next: Save | undefined = book.queued.get(id);
            book.queued.delete(id);
            if (result === null) {
                giving.undo();
                if (next !== undefined) {
                    send(at, id, next);
                } else {
                    book.targets.delete(id);
                }
                bump();
                return;
            }
            if (result.ok) {
                giving.confirm();
                book.saved.set(id, to);
                onSaved?.(id, to, result.github);
                if (result.github !== undefined && isCurrent()) {
                    onGitHub?.(key, id, result.github);
                }
                // A waiting save is sent even when the page changed since the drop (G9).
                if (next !== undefined && next.to !== to) {
                    send(at, id, next);
                } else {
                    next?.giving.confirm();
                }
            } else {
                // The waiting save is dropped too, so what it recorded is taken back first.
                next?.giving.undo();
                giving.undo();
            }
            // A write for an earlier repository, person or load lands, but its result is not shown (G23).
            if (!isCurrent()) {
                return;
            }
            if (result.ok) {
                bump();
                return;
            }
            // Drop any waiting target and go back to the last band Raiden saved (G21, G24).
            book.targets.delete(id);
            bump();
            if (loaded.has(id)) {
                onRollback?.(id);
            }
            // The backend refuses an issue of another repository that is not in the project (D8).
            const issue = child ?? issueOf(id);
            const repo: string | undefined = issue?.repo?.toLowerCase() === ownRepo(at) ? undefined : issue?.repo;
            const cause: MoveCause = result.cause === "unknown-issue" && repo !== undefined ? "foreign" : result.cause;
            report(drop, { number: issue?.number ?? null, ...(repo !== undefined ? { repo } : {}), cause });
        });
    };

    // One save per issue at a time: a later one waits for it, with the newest target (D6).
    const enqueue = (at: Repo, id: string, made: Omit<Save, "giving">): void => {
        const save: Save = { ...made, giving: store.give(id, made.drop.seq, made.to) };
        book.targets.set(id, save.to);
        if (book.inFlight.has(id)) {
            // The waiting save it replaces is never sent.
            book.queued.get(id)?.giving.undo();
            book.queued.set(id, save);
        } else {
            send(at, id, save);
        }
    };

    // Finds the children below the moved issues and saves those that follow, once the earlier
    // moves have decided theirs (epic #373, D5, D6). It goes on after a repository switch (D10).
    const followChildren = (at: Repo, moved: string[], to: string | null, drop: Drop, search: ChildSearch): void => {
        const still: () => boolean = watchPerson?.() ?? (() => true);
        book.checking++;
        store.order(async () => {
            try {
                const found: FollowFound = still() ? await search(drop.seq, still) : { followers: [], incomplete: false };
                if (!still()) {
                    return;
                }
                const followers: Follower[] = found.followers.filter((f: Follower) => f.sprint !== to && !moved.includes(f.id) && !store.givenAfter(f.id, drop.seq));
                for (const f of followers) {
                    enqueue(at, f.id, { to, drop, child: { number: f.number, repo: f.repo, still } });
                }
                if (found.incomplete && isCurrent()) {
                    report(drop, null, true);
                }
            } finally {
                book.checking--;
                bump();
            }
        });
    };

    // The band the row shows now: its newest target, else its saved band, else its loaded band.
    const shownOf = (id: string): string | null | undefined =>
        book.targets.has(id) ? book.targets.get(id) : book.saved.has(id) ? book.saved.get(id) : loaded.get(id);

    const moveAll = (ids: string[], to: string | null, search?: ChildSearch): string[] => {
        if (!mayEdit || !repo) {
            return [];
        }
        const at: Repo = repo;
        if (idle(book)) {
            book.left = nothingLeft();
        }
        const drop: Drop = { seq: store.nextSeq(), left: book.left };
        const changed: string[] = ids.filter((id: string, i: number) => loaded.has(id) && shownOf(id) !== to && ids.indexOf(id) === i);
        for (const id of changed) {
            enqueue(at, id, { to, drop });
        }
        if (changed.length > 0) {
            if (search) {
                followChildren(at, ids, to, drop, search);
            }
            bump();
        }
        return changed;
    };

    const move = (id: string, to: string | null): boolean => moveAll([id], to).length > 0;

    const saving: number = book.inFlight.size;
    const notice: string | null =
        book.checking > 0
            ? "Checking for other children…"
            : saving > 0
              ? `Saving ${saving} ${saving === 1 ? "move" : "moves"}…`
              : book.shown !== null
                ? dropNotice(book.shown.failures, book.shown.incomplete)
                : null;
    const dismissError = (): void => {
        book.shown = null;
        bump();
    };
    return { bands, move, moveAll, notice, dismissError, saving: !idle(book) };
}
