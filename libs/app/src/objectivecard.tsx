// The ranked objectives on a sprint card (epic #263, story #266, D6, D7, D8). Everyone sees the
// objectives in rank order as plain text. A goal editor gets one one-line field per objective and
// an empty row at the bottom, and each change is sent to the backend as one write (D3).
import type { VNode } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { GitHubGateway } from "./gateway.ts";
import type { Repo } from "./repo.tsx";
import type { Objective } from "./groomingsync.ts";
import {
    OBJECTIVE_CAP,
    OBJECTIVE_CAUSE_TEXT,
    applyMove,
    moveTarget,
    newObjectiveId,
    normalizeObjective,
    offersAddRow,
    saveObjective,
    shownRows,
    type ObjectiveCause,
    type ObjectiveChange,
} from "./objectives.ts";

interface SprintObjectivesProps {
    gateway: GitHubGateway;
    repo: Repo;
    sprint: string;
    sprintName: string;
    // The objectives the Grooming sync returned, in rank order.
    saved: Objective[];
    limit: number;
    mayEdit: boolean;
    // Hears each list the store confirmed, also after the card went away.
    onSaved?: (items: Objective[]) => void;
}

// The private data an objective drag carries. A drop accepts only this, and only from its own card (D9, G16).
export const OBJECTIVE_MARKER: string = "application/x-raiden-objective";
export const RANK_HINT: string = "Alt+Up and Alt+Down move the focused objective.";

export const LIMIT_NOTE: string = "This sprint holds the most objectives the repository allows. Settings changes the limit.";

export function SprintObjectives(props: SprintObjectivesProps): VNode | null {
    // Text is rendered as text only, so markup in an objective is never read as markup (G18).
    if (!props.mayEdit) {
        return props.saved.length === 0 ? null : (
            <ol class="rd-band__objectives" aria-label={`Objectives for ${props.sprintName}`}>
                {props.saved.map((o: Objective) => (
                    <li key={o.id} class="rd-band__objective">
                        {o.text}
                    </li>
                ))}
            </ol>
        );
    }
    return <ObjectiveEditor {...props} />;
}

function ObjectiveEditor({ gateway, repo, sprint, sprintName, saved, limit, onSaved }: SprintObjectivesProps): VNode {
    // The list as the store last confirmed it, the text typed into rows and not yet saved, and the
    // adds waiting for their answer.
    const [list, setList] = useState<Objective[]>(saved);
    const [drafts, setDrafts] = useState<Record<string, string>>({});
    const [adds, setAdds] = useState<Objective[]>([]);
    const [fresh, setFresh] = useState<string>("");
    const [saving, setSaving] = useState<boolean>(false);
    const [failed, setFailed] = useState<ObjectiveCause | null>(null);
    // Moves not yet confirmed. The card shows them applied, and returns to the saved order when one fails (D9, G17).
    const [moves, setMoves] = useState<{ id: string; after: string }[]>([]);
    const [announce, setAnnounce] = useState<string>("");
    const dragging = useRef<string | null>(null);
    const refocus = useRef<string | null>(null);
    const listEl = useRef<HTMLOListElement>(null);
    // One ordered queue per card, one write at a time; a failure holds the rest back (D6, G24).
    const queue = useRef<ObjectiveChange[]>([]);
    const inFlight = useRef<boolean>(false);
    const halted = useRef<boolean>(false);
    const confirmed = useRef<Objective[]>(saved);
    const mounted = useRef<boolean>(true);
    const addField = useRef<HTMLInputElement>(null);
    useEffect(
        () => () => {
            mounted.current = false;
        },
        [],
    );

    // A fresh sync answer replaces the list shown while nothing is waiting to be saved.
    useEffect(() => {
        if (saved !== confirmed.current && !inFlight.current && queue.current.length === 0 && !halted.current) {
            confirmed.current = saved;
            setList(saved);
        }
    }, [saved]);

    const pump = (): void => {
        const next: ObjectiveChange | undefined = queue.current[0];
        if (next === undefined || inFlight.current || halted.current) {
            if (next === undefined && mounted.current) {
                setSaving(false);
            }
            return;
        }
        inFlight.current = true;
        if (mounted.current) {
            setSaving(true);
            setFailed(null);
        }
        void saveObjective(gateway, repo, sprint, next).then((result) => {
            inFlight.current = false;
            if (!result.ok) {
                halted.current = true;
                if (mounted.current) {
                    setSaving(false);
                    setFailed(result.cause);
                }
                return;
            }
            const done: ObjectiveChange | undefined = queue.current.shift();
            if (done?.change === "move" && mounted.current) {
                setMoves((m) => m.slice(1));
            }
            confirmed.current = result.items;
            onSaved?.(result.items);
            if (mounted.current) {
                const ids: Set<string> = new Set(result.items.map((o: Objective) => o.id));
                setList(result.items);
                setAdds((a: Objective[]) => a.filter((x: Objective) => !ids.has(x.id)));
                // Text the person has typed and not saved stays in its row (G25).
                setDrafts((d: Record<string, string>) => {
                    const kept: Record<string, string> = {};
                    for (const o of result.items) {
                        if (d[o.id] !== undefined && d[o.id] !== o.text) {
                            kept[o.id] = d[o.id]!;
                        }
                    }
                    return kept;
                });
            }
            pump();
        });
    };

    const enqueue = (change: ObjectiveChange): void => {
        queue.current.push(change);
        pump();
    };

    const base: Objective[] = shownRows(list, drafts, adds);
    // While a write has failed the card shows the saved order; Try again shows the moves again.
    const rows: Objective[] = failed === null ? moves.reduce((acc: Objective[], m) => applyMove(acc, m.id, m.after), base) : base;

    useEffect(() => {
        if (refocus.current !== null) {
            const id: string = refocus.current;
            refocus.current = null;
            listEl.current?.querySelector<HTMLInputElement>(`[data-objective="${id}"]`)?.focus();
        }
    });

    const moveRow = (id: string, to: number): void => {
        const from: number = rows.findIndex((o: Objective) => o.id === id);
        if (from < 0 || to < 0 || to >= rows.length || to === from) {
            return;
        }
        const after: string = moveTarget(rows, id, to);
        setMoves((m) => [...m, { id, after }]);
        setAnnounce(`Rank ${to + 1} of ${rows.length}`);
        refocus.current = id;
        enqueue({ change: "move", id, after });
    };

    const commitRow = (o: Objective, raw: string): void => {
        const value: string = normalizeObjective(raw);
        const isAdd: boolean = adds.some((a: Objective) => a.id === o.id) && !list.some((x: Objective) => x.id === o.id);
        if (isAdd) {
            // An edit of a new row queues behind its add (D4, D6).
            setDrafts((d) => ({ ...d, [o.id]: value }));
            enqueue(value === "" ? { change: "remove", id: o.id } : { change: "text", id: o.id, text: value });
            return;
        }
        const was: string | undefined = list.find((x: Objective) => x.id === o.id)?.text;
        if (was === undefined) {
            return;
        }
        if (value === "") {
            setDrafts((d) => ({ ...d, [o.id]: "" }));
            enqueue({ change: "remove", id: o.id });
        } else if (value !== was) {
            setDrafts((d) => ({ ...d, [o.id]: value }));
            enqueue({ change: "text", id: o.id, text: value });
        } else {
            setDrafts((d) => {
                const { [o.id]: _gone, ...rest } = d;
                return rest;
            });
        }
    };

    const commitAdd = (raw: string): void => {
        const value: string = normalizeObjective(raw);
        setFresh("");
        if (value === "" || !offersAddRow(rows.length, limit)) {
            return;
        }
        const id: string = newObjectiveId();
        setAdds((a) => [...a, { id, text: value }]);
        enqueue({ change: "add", id, text: value });
    };

    const retry = (): void => {
        halted.current = false;
        setFailed(null);
        pump();
    };

    const atLimit: boolean = !offersAddRow(rows.length, limit);
    return (
        <div class="rd-band__objectives-edit">
            <h3 class="rd-text-small rd-band__objectives-title" id={`rd-objectives-${sprint}`}>
                Objectives
            </h3>
            <ol ref={listEl} class="rd-band__objectives" aria-labelledby={`rd-objectives-${sprint}`}>
                {rows.map((o: Objective, i: number) => (
                    <li
                        key={o.id}
                        class="rd-band__objective"
                        onDragOver={(e: DragEvent) => {
                            if (dragging.current !== null && Array.from((e.dataTransfer?.types ?? []) as ArrayLike<string>).includes(OBJECTIVE_MARKER)) {
                                e.preventDefault();
                                e.stopPropagation();
                                if (e.dataTransfer) {
                                    e.dataTransfer.dropEffect = "move";
                                }
                            }
                        }}
                        onDrop={(e: DragEvent) => {
                            const id: string | null = dragging.current;
                            const types: string[] = Array.from((e.dataTransfer?.types ?? []) as ArrayLike<string>);
                            if (id === null || types.length !== 1 || types[0] !== OBJECTIVE_MARKER) {
                                return;
                            }
                            e.preventDefault();
                            e.stopPropagation();
                            dragging.current = null;
                            moveRow(id, i);
                        }}
                    >
                        <span
                            class="rd-band__handle rd-text-small"
                            aria-hidden="true"
                            draggable={rows.length > 1}
                            onDragStart={(e: DragEvent) => {
                                e.stopPropagation();
                                dragging.current = o.id;
                                e.dataTransfer?.setData(OBJECTIVE_MARKER, o.id);
                                if (e.dataTransfer) {
                                    e.dataTransfer.effectAllowed = "move";
                                }
                            }}
                            onDragEnd={() => (dragging.current = null)}
                        >
                            ⠿
                        </span>
                        <span class="rd-band__rank rd-text-small" aria-hidden="true">{`${i + 1}.`}</span>
                        <input
                            data-objective={o.id}
                            type="text"
                            class="rd-input rd-input--inline rd-band__objective-field"
                            maxLength={OBJECTIVE_CAP}
                            aria-label={`Objective ${i + 1} for ${sprintName}`}
                            value={o.text}
                            onInput={(e) => {
                                const value: string = (e.currentTarget as HTMLInputElement).value;
                                setDrafts((d) => ({ ...d, [o.id]: value }));
                            }}
                            onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                    e.preventDefault();
                                    (e.currentTarget as HTMLInputElement).blur();
                                } else if (e.altKey && !e.shiftKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    moveRow(o.id, i + (e.key === "ArrowUp" ? -1 : 1));
                                }
                            }}
                            onBlur={(e) => commitRow(o, (e.currentTarget as HTMLInputElement).value)}
                        />
                    </li>
                ))}
                {!atLimit && (
                    <li class="rd-band__objective rd-band__objective--add">
                        <span class="rd-band__rank rd-text-small" aria-hidden="true">{`${rows.length + 1}.`}</span>
                        <input
                            ref={addField}
                            type="text"
                            class="rd-input rd-input--inline rd-band__objective-field"
                            maxLength={OBJECTIVE_CAP}
                            placeholder="Add objective"
                            aria-label={`New objective for ${sprintName}`}
                            value={fresh}
                            onInput={(e) => setFresh((e.currentTarget as HTMLInputElement).value)}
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
            {rows.length > 1 && (
                <p class="rd-band__goal-state rd-text-small" data-objectives-hint="">
                    {RANK_HINT}
                </p>
            )}
            <span class="rd-sr-only" role="status">
                {announce}
            </span>
            {atLimit && (
                <p class="rd-band__goal-state rd-text-small" data-objectives-limit="">
                    {LIMIT_NOTE}
                </p>
            )}
            {saving && !failed && (
                <span class="rd-band__goal-state rd-text-small" role="status">
                    Saving
                </span>
            )}
            {failed !== null && (
                <div class="rd-band__goal-failed">
                    <p class="rd-band__goal-state rd-text-small" role="alert">
                        {`Not saved. ${OBJECTIVE_CAUSE_TEXT[failed]}`}
                    </p>
                    <button type="button" class="rd-btn rd-btn--sm" onClick={retry}>
                        Try again
                    </button>
                </div>
            )}
        </div>
    );
}
