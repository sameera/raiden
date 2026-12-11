// The objectives on a sprint card (epic #263, story #266, D1, D3, D4, D6, D7, D8). A goal editor
// gets an ordered list of one-line fields and an empty add row. Everyone else reads plain text.
// Each card sends one change at a time, in the order the editor made them (D6).
import type { VNode } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { GitHubGateway } from "./gateway.ts";
import type { Repo } from "./repo.tsx";
import {
    OBJECTIVE_CAP,
    OBJECTIVE_CAUSE_TEXT,
    adoptSaved,
    newObjectiveId,
    normalizeObjective,
    rowsOf,
    saveObjective,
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

type SaveState = { kind: "idle" } | { kind: "saving" } | { kind: "failed"; cause: ObjectiveCause };

function ObjectiveEditor({ gateway, repo, sprint, sprintName, saved, limit, onSaved }: SprintObjectivesProps): VNode {
    const [rows, setRows] = useState<ObjectiveRow[]>(() => rowsOf(saved));
    const [addText, setAddText] = useState<string>("");
    const [state, setState] = useState<SaveState>({ kind: "idle" });
    // The card write queue: changes in the order made, one in flight, none after a failure until
    // Try again (D6). `intended` is the text each objective will hold once the queue is done.
    const queue = useRef<ObjectiveChange[]>([]);
    const inFlight = useRef<boolean>(false);
    const failed = useRef<boolean>(false);
    const mounted = useRef<boolean>(true);
    const intended = useRef<Map<string, string>>(new Map(saved.map((o: Objective) => [o.id, o.text])));
    useEffect(
        () => () => {
            mounted.current = false;
        },
        [],
    );

    const adopt = (list: Objective[]): void => {
        for (const o of list) {
            if (!queue.current.some((c: ObjectiveChange) => c.id === o.id)) {
                intended.current.set(o.id, o.text);
            }
        }
        setRows((rows: ObjectiveRow[]) => adoptSaved(rows, list));
    };

    // A fresh sync answer while the card is idle shows the list as saved, keeping typed text (G25).
    useEffect(() => {
        if (!inFlight.current && !failed.current && queue.current.length === 0) {
            adopt(saved);
        }
    }, [saved]);

    // A write keeps going after the card goes away, so it lands on its own repository and sprint,
    // but its result is never shown on another page.
    const pump = (): void => {
        if (inFlight.current || failed.current) {
            return;
        }
        const change: ObjectiveChange | undefined = queue.current[0];
        if (change === undefined) {
            if (mounted.current) {
                setState({ kind: "idle" });
            }
            return;
        }
        inFlight.current = true;
        if (mounted.current) {
            setState({ kind: "saving" });
        }
        void saveObjective(gateway, repo, sprint, change).then((result) => {
            inFlight.current = false;
            if (!result.ok) {
                failed.current = true;
                if (mounted.current) {
                    setState({ kind: "failed", cause: result.cause });
                }
                return;
            }
            queue.current.shift();
            onSaved?.(result.objectives);
            if (mounted.current) {
                adopt(result.objectives);
            }
            pump();
        });
    };
    const enqueue = (change: ObjectiveChange): void => {
        queue.current.push(change);
        pump();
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

    const commitRow = (id: string, raw: string): void => {
        const text: string = normalizeObjective(raw);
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
        failed.current = false;
        pump();
    };

    const atLimit: boolean = rows.length >= limit;
    return (
        <div class="rd-band__objectives">
            <p class="rd-objectives__title rd-text-small" id={`rd-obj-${sprint}`}>
                Objectives
            </p>
            <ol class="rd-objectives" aria-labelledby={`rd-obj-${sprint}`}>
                {rows.map((row: ObjectiveRow, i: number) => (
                    <li class="rd-objective" key={row.id}>
                        <span class="rd-objective__rank">{i + 1}</span>
                        <input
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
                                }
                            }}
                            onBlur={(e) => commitRow(row.id, (e.currentTarget as HTMLInputElement).value)}
                        />
                    </li>
                ))}
                {!atLimit && (
                    <li class="rd-objective-add" key="add">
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
            {atLimit && (
                <p class="rd-objectives__note rd-text-small">This sprint holds the most objectives the repository allows. Change the limit in Settings.</p>
            )}
            {state.kind === "saving" && (
                <span class="rd-band__goal-state rd-text-small" role="status">
                    Saving
                </span>
            )}
            {state.kind === "failed" && (
                <div class="rd-band__goal-failed">
                    <p class="rd-band__goal-state rd-text-small" role="alert">
                        {`Not saved. ${OBJECTIVE_CAUSE_TEXT[state.cause]}`}
                    </p>
                    <button type="button" class="rd-btn rd-btn--sm" onClick={retry}>
                        Try again
                    </button>
                </div>
            )}
        </div>
    );
}
