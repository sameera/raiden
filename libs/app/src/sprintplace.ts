// The sprint placement save (epic #311, story #313, D1, D4, D9). The page sends only the repository,
// the sprint and the milestone the lead chose. Raiden's backend checks the role and its own records
// and saves one choice per sprint. Nothing is written to GitHub (G14).
import { useMemo, useRef, useState } from "preact/hooks";
import type { GitHubResult } from "@raiden/shared";
import type { GitHubGateway } from "./gateway.ts";
import type { Repo } from "./repo.tsx";
import { createLimiter, type Limiter } from "./subtree.ts";
import type { Choices } from "./timelinelogic.ts";

export const PLACE_PATH: string = "/grooming/place";
// The private data a sprint drag carries. It differs from the row marker, so a band takes an issue
// drop and a sprint drop without confusing them (D5, G16).
export const SPRINT_MARKER: string = "application/x-raiden-sprint";

export type PlaceCause = "not-allowed" | "sprint-gone" | "milestone-gone" | "milestone-closed" | "milestone-undated" | "backend-unavailable" | "other";
export type PlaceSave = { ok: true } | { ok: false; cause: PlaceCause };

const REASONS: Record<string, PlaceCause> = {
    "unknown-sprint": "sprint-gone",
    "unknown-milestone": "milestone-gone",
    "milestone-closed": "milestone-closed",
    "milestone-undated": "milestone-undated",
};

function causeOf(result: GitHubResult & { ok: false }): PlaceCause {
    const reason: PlaceCause | undefined = result.reason === undefined ? undefined : REASONS[result.reason];
    if (reason !== undefined) {
        return reason;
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

export const PLACE_CAUSE_TEXT: Record<PlaceCause, string> = {
    "not-allowed": "You are not allowed to move this repository's sprints.",
    "sprint-gone": "That sprint no longer exists.",
    "milestone-gone": "That milestone no longer exists.",
    "milestone-closed": "That milestone is closed.",
    "milestone-undated": "That milestone has no due date.",
    "backend-unavailable": "Raiden's backend is unavailable.",
    other: "Something went wrong.",
};

// Saves `milestone` as the sprint's choice; null is "no milestone" (story #314). The repository and sprint are fixed when the write
// starts, so it lands where the drop was made.
export async function savePlace(gateway: GitHubGateway, repo: Repo, sprint: string, milestone: string | null): Promise<PlaceSave> {
    let result: GitHubResult;
    try {
        result = await gateway.request({ to: "backend", path: PLACE_PATH, method: "POST", body: { owner: repo.owner, name: repo.name, sprint, milestone } });
    } catch {
        return { ok: false, cause: "backend-unavailable" };
    }
    return result.ok ? { ok: true } : { ok: false, cause: causeOf(result) };
}

// One page load's sprint drops: per sprint, the place the lead last dropped it on, at most one save
// running and the newest place waiting (D9).
interface PlaceBook {
    targets: Map<string, string | null>;
    inFlight: Set<string>;
    queued: Map<string, string | null>;
}

export interface SprintPlaces {
    // The saved choices with the drops still waiting for their save on top.
    choices: Choices;
    // Shows the sprint under the milestone, or under no milestone when it is null, at once and saves
    // it. `shown` is the milestone the sprint shows under now, or null. False, with nothing saved,
    // when the sprint already shows there (D7).
    place: (sprint: string, milestone: string | null, shown: string | null) => boolean;
    // The announced status: the saves still running, else the last failure, else null.
    notice: string | null;
    saving: boolean;
    dismissError: () => void;
}

interface PlaceArgs {
    gateway: GitHubGateway;
    repo: Repo | null;
    // The repository and person the page shows; a change starts a fresh book.
    pageKey: string;
    // The choices the page has confirmed: the last answer with every confirmed save on top.
    saved: Choices;
    // The edit gate: no sprint moves while the page shows last-seen data (G27).
    mayEdit: boolean;
    nameOf: (sprint: string) => string;
    // Hears every confirmed save, also one that lands after the page changed.
    onSaved: (sprint: string, milestone: string | null) => void;
}

export function useSprintPlaces({ gateway, repo, pageKey, saved, mayEdit, nameOf, onSaved }: PlaceArgs): SprintPlaces {
    const book: PlaceBook = useMemo(() => ({ targets: new Map(), inFlight: new Set(), queued: new Map() }), [pageKey]);
    const current = useRef<PlaceBook>(book);
    current.current = book;
    const limiter = useRef<Limiter>(createLimiter(4));
    const [version, setVersion] = useState<number>(0);
    const [failure, setFailure] = useState<{ book: PlaceBook; text: string } | null>(null);
    const bump = (): void => setVersion((v: number) => v + 1);
    const choices: Choices = useMemo(() => new Map([...saved, ...book.targets]), [saved, book, version]);

    const send = (at: Repo, sprint: string, to: string | null): void => {
        book.inFlight.add(sprint);
        void limiter.current.run(() => savePlace(gateway, at, sprint, to)).then((result: PlaceSave) => {
            book.inFlight.delete(sprint);
            const next: string | null | undefined = book.queued.get(sprint);
            book.queued.delete(sprint);
            if (result.ok) {
                onSaved(sprint, to);
                // A waiting place is sent even when the page changed since the drop.
                if (next !== undefined && next !== to) {
                    send(at, sprint, next);
                } else if (current.current === book && next === undefined && book.targets.get(sprint) === to) {
                    book.targets.delete(sprint);
                }
                if (current.current === book) {
                    bump();
                }
                return;
            }
            if (current.current !== book) {
                return;
            }
            // A failed save drops any waiting place: the sprint goes back to its last saved place.
            book.targets.delete(sprint);
            bump();
            setFailure({ book, text: `The move of ${nameOf(sprint)} was not saved. ${PLACE_CAUSE_TEXT[result.cause]}` });
        });
    };

    const place = (sprint: string, milestone: string | null, shown: string | null): boolean => {
        if (!mayEdit || !repo || shown === milestone) {
            return false;
        }
        book.targets.set(sprint, milestone);
        if (book.inFlight.has(sprint)) {
            book.queued.set(sprint, milestone);
        } else {
            send(repo, sprint, milestone);
        }
        bump();
        return true;
    };

    const saving: number = book.inFlight.size;
    const notice: string | null = saving > 0 ? `Saving ${saving} ${saving === 1 ? "sprint move" : "sprint moves"}…` : failure !== null && failure.book === book ? failure.text : null;
    return { choices, place, notice, saving: saving > 0, dismissError: () => setFailure(null) };
}
