// The objectives on a sprint card (epic #263, stories #266 and #267, D1, D3, D4, D6, D7, D8, D9). A
// goal editor gets an ordered list of one-line fields and an empty add row, and moves a rank by drag
// or by Alt+Up and Alt+Down. Everyone else reads plain text. Each card sends one change at a time,
// in the order the editor made them (D6).
import type { VNode } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { CardQueue } from "./cardqueue.ts";
import type { GitHubGateway } from "./gateway.ts";
import type { Repo } from "./repo.tsx";
import {
    OBJECTIVE_CAP,
    OBJECTIVE_CAUSE_TEXT,
    adoptSaved,
    inSavedOrder,
    moveBelow,
    newObjectiveId,
    normalizeObjective,
    placeAfter,
    rowsOf,
    saveObjective,
    slotOf,
    type Objective,
    type ObjectiveCause,
    type ObjectiveChange,
    type ObjectiveRow,
} from "./objectives.ts";

interface SprintObjectivesProps {
    gateway: GitHubGateway;
    repo: Repo;
    sprint: string;
    sprintName: string;
    // The objectives the Grooming sync returned, in rank order.
    saved: Objective[];
    // The most objectives a sprint of this repository holds.
    limit: number;
    mayEdit: boolean;
    // Hears each list the store confirmed, also after the card went away.
    onSaved?: (items: Objective[]) => void;
    // The card's write queue, shared with the sprint goal (D6). A card without one keeps its own.
    queue?: CardQueue;
}

export function SprintObjectives(props: SprintObjectivesProps): VNode | null {
    if (!props.mayEdit) {
        // Text is rendered as text only, so markup in an objective is never read as markup (G18).
        return props.saved.length === 0 ? null : (
            <div class="rd-band__objectives">
                <p class="rd-objectives__title rd-text-small" id={`rd-obj-${props.sprint}`}>
                    Objectives
                </p>
                <ol class="rd-objectives" aria-labelledby={`rd-obj-${props.sprint}`}>
                    {props.saved.map((o: Objective, i: number) => (
                        <li class="rd-objective" key={o.id}>
                            <span class="rd-objective__rank">{i + 1}</span>
                            <span class="rd-objective__text">{o.text}</span>
                        </li>
                    ))}
                </ol>
            </div>
        );
    }
    return <ObjectiveEditor {...props} />;
}

// An objective drag carries only this marker, never an issue row's, so no issue drop target takes it
// (D9, G16).
const OBJECTIVE_MARKER: string = "application/x-raiden-objective";

// The rows after the queued moves are applied to them, in the order they were made.
const foldMoves = (rows: ObjectiveRow[], queue: ObjectiveChange[]): ObjectiveRow[] =>
    queue.reduce((acc: ObjectiveRow[], c: ObjectiveChange) => (c.kind === "move" ? moveBelow(acc, c.id, c.after) : acc), rows);

type SaveState = { kind: "idle" } | { kind: "saving" } | { kind: "failed"; cause: ObjectiveCause };

// A refusal that sending the same change again cannot change: the objective is gone, or the sprint is
// full. Such a change leaves the queue at once, so the later changes go on (D3, D6).
const isFinal = (cause: ObjectiveCause): boolean => cause === "gone" || cause === "limit";

function ObjectiveEditor({ gateway, repo, sprint, sprintName, saved, limit, onSaved, queue: shared }: SprintObjectivesProps): VNode {
    const [rows, setRows] = useState<ObjectiveRow[]>(() => rowsOf(saved));
    const [addText, setAddText] = useState<string>("");
    const [state, setState] = useState<SaveState>({ kind: "idle" });
    // The cause of the last change refused for good, shown until its kept text is sent again or
    // emptied. `dropped` holds the rows whose text such a refusal left unsaved.
    const [refused, setRefused] = useState<ObjectiveCause | null>(null);
    const dropped = useRef<Set<string>>(new Set());
    // The card write queue: changes in the order made, one in flight, none after a failure until
    // Try again (D6). `intended` is the text each objective will hold once the queue is done.
    const queue = useRef<ObjectiveChange[]>([]);
    const own = useRef<CardQueue>(shared ?? new CardQueue());
    const cardQueue: CardQueue = shared ?? own.current;
    const failed = useRef<boolean>(false);
    const mounted = useRef<boolean>(true);
    const intended = useRef<Map<string, string>>(new Map(saved.map((o: Objective) => [o.id, o.text])));
    // The order the store last confirmed, the objective being dragged, the objective to focus once a
    // move has been drawn, and what the status line says about the last move.
    const savedIds = useRef<string[]>(saved.map((o: Objective) => o.id));
    const dragging = useRef<string | null>(null);
    const refocus = useRef<string | null>(null);
    const listRef = useRef<HTMLOListElement>(null);
    const [announce, setAnnounce] = useState<string>("");
    useEffect(
        () => () => {
            mounted.current = false;
        },
        [],
    );

    useEffect(() => {
        const id: string | null = refocus.current;
        refocus.current = null;
        // Moving a focused field in the page can drop its focus; give it back, but never take focus
        // from a field the editor is typing in.
        const lost: boolean = document.activeElement === null || document.activeElement === document.body || document.activeElement.getAttribute("data-id") === id;
        if (id !== null && lost) {
            listRef.current?.querySelector<HTMLInputElement>(`input[data-id="${id}"]`)?.focus();
        }
    });

    const adopt = (list: Objective[]): void => {
        savedIds.current = list.map((o: Objective) => o.id);
        // Moves still waiting stay drawn in place over the saved list (D7).
        const waiting: ObjectiveChange[] = failed.current ? [] : [...queue.current];
        for (const o of list) {
            if (!queue.current.some((c: ObjectiveChange) => c.id === o.id)) {
                intended.current.set(o.id, o.text);
            }
        }
        setRows((rows: ObjectiveRow[]) => foldMoves(adoptSaved(rows, list), waiting));
    };

    // A fresh sync answer while the card is idle shows the list as saved, keeping typed text (G25).
    useEffect(() => {
        if (!failed.current && queue.current.length === 0) {
            adopt(saved);
        }
    }, [saved]);

    // A write keeps going after the card goes away, so it lands on its own repository and sprint,
    // but its result is never shown on another page.
    const enqueue = (change: ObjectiveChange): void => {
        queue.current.push(change);
        cardQueue.push(async (): Promise<boolean> => {
            if (mounted.current) {
                setState({ kind: "saving" });
            }
            const result = await saveObjective(gateway, repo, sprint, change);
            if (!result.ok && isFinal(result.cause)) {
                // The row keeps its text as an unsaved row, for Try again to enter as a new one (G23).
                queue.current.shift();
                if (change.kind === "add" || change.kind === "text") {
                    intended.current.delete(change.id);
                    dropped.current.add(change.id);
                }
                if (mounted.current) {
                    setRows((rows: ObjectiveRow[]) =>
                        inSavedOrder(
                            rows.map((r: ObjectiveRow) => (dropped.current.has(r.id) ? { ...r, saved: null } : r)),
                            savedIds.current,
                        ),
                    );
                    setRefused(dropped.current.size > 0 ? result.cause : null);
                    if (queue.current.length === 0) {
                        setState({ kind: "idle" });
                    }
                }
                return true;
            }
            if (!result.ok) {
                failed.current = true;
                if (mounted.current) {
                    // The objectives return to the saved order (G17).
                    setRows((rows: ObjectiveRow[]) => inSavedOrder(rows, savedIds.current));
                    setState({ kind: "failed", cause: result.cause });
                }
                return false;
            }
            queue.current.shift();
            onSaved?.(result.objectives);
            if (mounted.current) {
                adopt(result.objectives);
                if (queue.current.length === 0) {
                    setState({ kind: "idle" });
                }
            }
            return true;
        });
    };

    const commitAdd = (raw: string): void => {
        const text: string = normalizeObjective(raw);
        if (text === "") {
            setAddText("");
            return;
        }
        const id: string = newObjectiveId();
        intended.current.set(id, text);
        setRows((rows: ObjectiveRow[]) => [...rows, { id, saved: null, draft: text }]);
        setAddText("");
        enqueue({ kind: "add", id, text });
    };

    // A row left by a refusal for good is sent again as a new objective, or dropped when emptied.
    const resend = (id: string, text: string): void => {
        dropped.current.delete(id);
        if (dropped.current.size === 0) {
            setRefused(null);
        }
        if (text === "") {
            setRows((rows: ObjectiveRow[]) => rows.filter((r: ObjectiveRow) => r.id !== id));
            return;
        }
        intended.current.set(id, text);
        enqueue({ kind: "add", id, text });
    };

    const commitRow = (id: string, raw: string): void => {
        const text: string = normalizeObjective(raw);
        if (dropped.current.has(id)) {
            const was: string = rows.find((r: ObjectiveRow) => r.id === id)?.draft ?? "";
            setRows((rows: ObjectiveRow[]) => rows.map((r: ObjectiveRow) => (r.id === id ? { ...r, draft: text } : r)));
            // Leaving the row unchanged sends nothing; Try again does.
            if (text !== normalizeObjective(was) || text === "") {
                resend(id, text);
            }
            return;
        }
        setRows((rows: ObjectiveRow[]) => rows.map((r: ObjectiveRow) => (r.id === id ? { ...r, draft: text } : r)));
        if (text === "") {
            if (intended.current.has(id)) {
                intended.current.delete(id);
                enqueue({ kind: "remove", id });
            }
        } else if (intended.current.get(id) !== text) {
            intended.current.set(id, text);
            enqueue({ kind: "text", id, text });
        }
    };

    const retry = (): void => {
        if (!failed.current) {
            for (const row of rows.filter((r: ObjectiveRow) => dropped.current.has(r.id))) {
                resend(row.id, normalizeObjective(row.draft));
            }
            return;
        }
        failed.current = false;
        const waiting: ObjectiveChange[] = [...queue.current];
        setRows((rows: ObjectiveRow[]) => foldMoves(rows, waiting));
        setState({ kind: "saving" });
        cardQueue.retry();
    };

    // One move, whether a drag or a key made it: draw the new order, send the place it names, and say
    // the new rank (G15).
    const reorder = (id: string, order: string[]): void => {
        const now: string[] = rows.map((r: ObjectiveRow) => r.id);
        if (order.join("\n") === now.join("\n")) {
            return;
        }
        refocus.current = id;
        setAnnounce(`Rank ${order.indexOf(id) + 1} of ${order.length}`);
        setRows((rows: ObjectiveRow[]) => moveBelow(rows, id, placeAfter(order, id)));
        enqueue({ kind: "move", id, after: placeAfter(order, id) });
    };
    const step = (id: string, by: -1 | 1): void => {
        const ids: string[] = rows.map((r: ObjectiveRow) => r.id);
        const neighbour: string | undefined = ids[ids.indexOf(id) + by];
        if (neighbour !== undefined) {
            reorder(id, slotOf(ids, id, neighbour, by < 0 ? "before" : "after"));
        }
    };
    // A drop lands before or after the row under the pointer, by that row's middle. A drag is taken
    // only from a handle of this card, and carries only the objective marker (G16).
    const accepts = (e: DragEvent): boolean => dragging.current !== null && Array.from((e.dataTransfer?.types ?? []) as ArrayLike<string>).includes(OBJECTIVE_MARKER);
    const dropOn = (target: string, side: (e: DragEvent) => "before" | "after"): Record<string, (e: DragEvent) => void> => ({
        onDragOver: (e: DragEvent) => {
            if (accepts(e)) {
                e.preventDefault();
                if (e.dataTransfer) {
                    e.dataTransfer.dropEffect = "move";
                }
            }
        },
        onDrop: (e: DragEvent) => {
            if (!accepts(e)) {
                return;
            }
            e.preventDefault();
            const id: string = dragging.current!;
            dragging.current = null;
            reorder(
                id,
                slotOf(
                    rows.map((r: ObjectiveRow) => r.id),
                    id,
                    target,
                    side(e),
                ),
            );
        },
    });
    const byPointer = (e: DragEvent): "before" | "after" => {
        const box: DOMRect = (e.currentTarget as HTMLElement).getBoundingClientRect();
        return e.clientY < box.top + box.height / 2 ? "before" : "after";
    };

    const atLimit: boolean = rows.length >= limit;
    return (
        <div class="rd-band__objectives">
            <p class="rd-objectives__title rd-text-small" id={`rd-obj-${sprint}`}>
                Objectives
            </p>
            <ol class="rd-objectives" aria-labelledby={`rd-obj-${sprint}`} ref={listRef}>
                {rows.map((row: ObjectiveRow, i: number) => (
                    <li class="rd-objective" key={row.id} {...dropOn(row.id, byPointer)}>
                        <span class="rd-objective__rank">{i + 1}</span>
                        <span
                            class="rd-objective__handle"
                            draggable={true}
                            aria-hidden="true"
                            title="Drag to change the rank"
                            onDragStart={(e: DragEvent) => {
                                dragging.current = row.id;
                                e.dataTransfer?.setData(OBJECTIVE_MARKER, row.id);
                                if (e.dataTransfer) {
                                    e.dataTransfer.effectAllowed = "move";
                                }
                            }}
                            onDragEnd={() => {
                                dragging.current = null;
                            }}
                        >
                            ⠿
                        </span>
                        <input
                            data-id={row.id}
                            aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                            type="text"
                            class="rd-input rd-input--inline rd-objective__field"
                            maxLength={OBJECTIVE_CAP}
                            aria-label={`Objective ${i + 1} of ${sprintName}`}
                            value={row.draft}
                            onInput={(e) => {
                                const value: string = (e.currentTarget as HTMLInputElement).value;
                                setRows((rows: ObjectiveRow[]) => rows.map((r: ObjectiveRow) => (r.id === row.id ? { ...r, draft: value } : r)));
                            }}
                            onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                    e.preventDefault();
                                    (e.currentTarget as HTMLInputElement).blur();
                                } else if (e.altKey && !e.shiftKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
                                    // Alt+Shift stays Grooming's key for moving between sprints.
                                    e.preventDefault();
                                    e.stopPropagation();
                                    step(row.id, e.key === "ArrowUp" ? -1 : 1);
                                }
                            }}
                            onBlur={(e) => commitRow(row.id, (e.currentTarget as HTMLInputElement).value)}
                        />
                    </li>
                ))}
                {!atLimit && (
                    <li class="rd-objective-add" key="add" {...dropOn(rows[rows.length - 1]?.id ?? "", () => "after")}>
                        <span class="rd-objective__rank">{rows.length + 1}</span>
                        <input
                            type="text"
                            class="rd-input rd-input--inline rd-objective__add"
                            maxLength={OBJECTIVE_CAP}
                            placeholder="Add objective"
                            aria-label={`New objective for ${sprintName}`}
                            value={addText}
                            onInput={(e) => setAddText((e.currentTarget as HTMLInputElement).value)}
                            onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                    e.preventDefault();
                                    commitAdd((e.currentTarget as HTMLInputElement).value);
                                }
                            }}
                            onBlur={(e) => commitAdd((e.currentTarget as HTMLInputElement).value)}
                        />
                    </li>
                )}
            </ol>
            {rows.length >= 2 && <p class="rd-objectives__hint rd-text-small">Drag a handle, or press Alt+Up or Alt+Down on an objective, to change its rank.</p>}
            {announce !== "" && (
                <span class="rd-objectives__announce" role="status" data-rank="">
                    {announce}
                </span>
            )}
            {atLimit && (
                <p class="rd-objectives__note rd-text-small">This sprint holds the most objectives the repository allows. Change the limit in Settings.</p>
            )}
            {state.kind === "saving" && (
                <span class="rd-band__goal-state rd-text-small" role="status">
                    Saving
                </span>
            )}
            {(state.kind === "failed" || refused !== null) && (
                <div class="rd-band__goal-failed">
                    <p class="rd-band__goal-state rd-text-small" role="alert">
                        {`Not saved. ${OBJECTIVE_CAUSE_TEXT[state.kind === "failed" ? state.cause : refused!]}`}
                    </p>
                    <button type="button" class="rd-btn rd-btn--sm" onClick={retry}>
                        Try again
                    </button>
                </div>
            )}
        </div>
    );
}
