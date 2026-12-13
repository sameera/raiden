// The ranked objectives on a sprint card (epic #263, story #266, D6, D7, D8). Everyone sees the
// objectives in rank order as plain text. A goal editor gets one one-line field per objective and
// an empty row at the bottom, and each change is sent to the backend as one write (D3).
import type { VNode } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { CardQueue } from "./cardqueue.ts";
import type { GitHubGateway } from "./gateway.ts";
import type { Repo } from "./repo.tsx";
import type { Objective } from "./groomingsync.ts";
import { OwnerTag, shownOwner, usePeopleCopy } from "./ownerdisplay.tsx";
import { OwnerField, type PeopleSource } from "./ownerfield.tsx";
import { atNames, resolveField, withToken, type OwnerRecord } from "./ownermenu.ts";
import { loadPeople, usePeopleStore, type PeopleCopy, type PeopleEntry } from "./peoplecopy.ts";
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

export interface SprintObjectivesProps {
    gateway: GitHubGateway;
    repo: Repo;
    sprint: string;
    sprintName: string;
    // The objectives the Grooming sync returned, in rank order.
    saved: Objective[];
    limit: number;
    mayEdit: boolean;
    // The signed-in person, whose copy of the repository's people and teams feeds the @ menu (epic #265).
    login?: string;
    // The card's one queue of saves, shared with its sprint goal (D6, G24).
    queue: CardQueue;
    // Hears each list the store confirmed, also after the card went away.
    onSaved?: (items: Objective[]) => void;
    // Hears the list after each add the store confirmed.
    onAdded?: (items: Objective[]) => void;
}

// The private data an objective drag carries. A drop accepts only this, and only from its own card (D9, G16).
export const OBJECTIVE_MARKER: string = "application/x-raiden-objective";
export const RANK_HINT: string = "Alt+Up and Alt+Down move the focused objective.";

export const LIMIT_NOTE: string = "This sprint holds the most objectives the repository allows. Settings changes the limit.";

export function SprintObjectives(props: SprintObjectivesProps): VNode | null {
    // The browser's copy gives the owner's current handle; showing asks GitHub nothing (epic #265, D2, G4).
    const copy = usePeopleCopy(props.login, props.repo);
    // Text is rendered as text only, so markup in an objective is never read as markup (G18).
    if (!props.mayEdit) {
        return props.saved.length === 0 ? null : (
            <ol class="rd-band__objectives" aria-label={`Objectives for ${props.sprintName}`}>
                {props.saved.map((o: Objective) => (
                    <li key={o.id} class="rd-band__objective">
                        {o.text}
                        <OwnerTag owner={o.owner} copy={copy} />
                    </li>
                ))}
            </ol>
        );
    }
    return <ObjectiveEditor {...props} />;
}

export const NEEDS_TEXT: string = "Type the objective's text.";

function ObjectiveEditor({ gateway, repo, sprint, sprintName, saved, limit, login, queue, onSaved, onAdded }: SprintObjectivesProps): VNode {
    // The list of people and teams for the @ menu: read from the browser's copy, with GitHub asked
    // in the background when the copy is old (epic #265, D9, D11).
    const peopleStore = usePeopleStore();
    const stillCopy = usePeopleCopy(login, repo);
    const [copy, setCopy] = useState<PeopleCopy | null>(null);
    const [peopleState, setPeopleState] = useState<"idle" | "loading" | "failed">("idle");
    const [needsText, setNeedsText] = useState<boolean>(false);
    const reading = useRef<Promise<PeopleEntry[]> | null>(null);
    const readPeople = (): Promise<PeopleEntry[]> => {
        if (!peopleStore || !login) {
            return Promise.resolve([]);
        }
        setPeopleState("loading");
        const read: Promise<PeopleEntry[]> = loadPeople({ store: peopleStore, gateway }, login, repo).then((got) => {
            if (!got.ok) {
                if (mounted.current) {
                    setPeopleState("failed");
                }
                return [];
            }
            if (mounted.current) {
                setCopy(got.copy);
                setPeopleState("idle");
            }
            void got.background?.then((fresh) => {
                if (fresh && mounted.current) {
                    setCopy(fresh);
                }
            });
            return got.copy.entries;
        });
        reading.current = read;
        return read;
    };
    // The owner as the field shows it: the copy's current handle when it holds the owner (D2, G3).
    const shown = (o: OwnerRecord | undefined): OwnerRecord | undefined => (o ? shownOwner(o, copy ?? stillCopy) : undefined);
    const source: PeopleSource | undefined =
        peopleStore && login
            ? { copy, state: peopleState, open: () => void readPeople(), ensure: () => (copy ? Promise.resolve(copy.entries) : (reading.current ?? readPeople())) }
            : undefined;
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
    // The objective whose removal awaits a yes or no.
    const [removing, setRemoving] = useState<string | null>(null);
    const dragging = useRef<string | null>(null);
    const refocus = useRef<string | null>(null);
    const listEl = useRef<HTMLOListElement>(null);
    // The card's queue sends one save at a time, in the order the changes were made, and holds the
    // rest back after a failure (D6, G24). `pending` counts this editor's changes not yet saved.
    const pending = useRef<number>(0);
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
        if (saved !== confirmed.current && pending.current === 0) {
            confirmed.current = saved;
            setList(saved);
        }
    }, [saved]);

    // A change is given its place in the queue when it is made. `next` may be a plan that finds the
    // change only when its turn comes, for an @name that waits for the people list (D11): the
    // card's later changes still go out after it, in the order they were made.
    const enqueue = (next: ObjectiveChange | (() => Promise<ObjectiveChange | null>), raw?: string): void => {
        pending.current += 1;
        let planned: Promise<ObjectiveChange | null> | undefined;
        queue.push({
            run: async () => {
                // A save sent again after Try again reuses the change it found the first time.
                planned ??= typeof next === "function" ? next() : Promise.resolve(next);
                const change: ObjectiveChange | null = await planned;
                if (change === null) {
                    pending.current -= 1;
                    return true;
                }
                if (mounted.current) {
                    setSaving(true);
                    setFailed(null);
                }
                const result = await saveObjective(gateway, repo, sprint, change);
                if (!result.ok) {
                    if (mounted.current) {
                        setSaving(false);
                        setFailed(result.cause);
                    }
                    return false;
                }
                pending.current -= 1;
                if (change.change === "move" && mounted.current) {
                    setMoves((m) => m.slice(1));
                }
                confirmed.current = result.items;
                onSaved?.(result.items);
                if (change.change === "add") {
                    onAdded?.(result.items);
                }
                if (mounted.current) {
                    setSaving(false);
                    const ids: Set<string> = new Set(result.items.map((o: Objective) => o.id));
                    setList(result.items);
                    setAdds((a: Objective[]) => a.filter((x: Objective) => !ids.has(x.id)));
                    // Text the person has typed and not saved stays in its row (G25).
                    setDrafts((d: Record<string, string>) => {
                        const kept: Record<string, string> = {};
                        for (const o of result.items) {
                            // A draft stays when it differs from what was saved and from what this save sent.
                            const sent: boolean = raw !== undefined && change.change !== "move" && change.change !== "remove" && change.id === o.id && d[o.id] === raw;
                            if (d[o.id] !== undefined && d[o.id] !== o.text && d[o.id] !== withToken(o.text, o.owner) && !sent) {
                                kept[o.id] = d[o.id]!;
                            }
                        }
                        return kept;
                    });
                }
                return true;
            },
        });
    };

    const base: Objective[] = shownRows(list, drafts, adds);
    // While a write has failed the card shows the saved order; Try again shows the moves again.
    const rows: Objective[] = failed === null ? moves.reduce((acc: Objective[], m) => applyMove(acc, m.id, m.after), base) : base;
    // The card as last shown, for a commit whose change is found after the people list arrives.
    const latest = useRef({ list, adds, rows });
    latest.current = { list, adds, rows };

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

    // Commits a field with the list of people and teams. A saved @name is matched against it. When no
    // copy has been read yet, the commit takes its place in the queue now and finds its change once
    // the list is read (D11, sprint-card-save-queue invariant 2).
    const commitWith = (raw: string, plan: (entries: PeopleEntry[]) => ObjectiveChange | null): void => {
        if (copy !== null || source === undefined || atNames(raw).length === 0) {
            const change: ObjectiveChange | null = plan(copy?.entries ?? []);
            if (change !== null) {
                enqueue(change, raw);
            }
        } else {
            const waiting: PeopleSource = source;
            enqueue(() => waiting.ensure().then(plan), raw);
        }
    };

    // What a field names when it is saved: the text without the @owner, and the owner (D11).
    const commitRow = (o: Objective, raw: string, picked: PeopleEntry | null): void => commitWith(raw, (entries) => planRow(o, raw, picked, entries));
    const planRow = (o: Objective, raw: string, picked: PeopleEntry | null, entries: PeopleEntry[]): ObjectiveChange | null => {
        const { list, adds } = latest.current;
        const isAdd: boolean = adds.some((a: Objective) => a.id === o.id) && !list.some((x: Objective) => x.id === o.id);
        const was: Objective | undefined = list.find((x: Objective) => x.id === o.id) ?? (isAdd ? adds.find((a: Objective) => a.id === o.id) : undefined);
        if (was === undefined) {
            return null;
        }
        const got = resolveField(raw, picked, shown(was.owner), entries);
        const value: string = normalizeObjective(got.text);
        if (value === "" && got.owner === null) {
            setNeedsText(false);
            setDrafts((d) => ({ ...d, [o.id]: "" }));
            return { change: "remove", id: o.id };
        }
        if (value === "") {
            // Text that is empty without the owner is not saved; the row asks for it and keeps what was typed.
            setNeedsText(true);
            setDrafts((d) => ({ ...d, [o.id]: raw }));
            return null;
        }
        setNeedsText(false);
        const textChanged: boolean = value !== was.text;
        // The same GitHub number is the same owner, whatever handle the field showed (D2).
        const ownerChanged: boolean = !(got.owner === null || was.owner === undefined ? got.owner === null && was.owner === undefined : got.owner.kind === was.owner.kind && got.owner.id === was.owner.id);
        if (!textChanged && !ownerChanged) {
            setDrafts((d) => {
                const { [o.id]: _gone, ...rest } = d;
                return rest;
            });
            return null;
        }
        setDrafts((d) => ({ ...d, [o.id]: raw }));
        // One change carries the text and the owner together; it names only what changed (D3, G10, G11).
        return { change: "edit", id: o.id, ...(textChanged ? { text: value } : {}), ...(ownerChanged ? { owner: got.owner } : {}) };
    };

    const commitAdd = (raw: string, picked: PeopleEntry | null): void => commitWith(raw, (entries) => planAdd(raw, picked, entries));
    const planAdd = (raw: string, picked: PeopleEntry | null, entries: PeopleEntry[]): ObjectiveChange | null => {
        const { rows } = latest.current;
        const got = resolveField(raw, picked, undefined, entries);
        const value: string = normalizeObjective(got.text);
        if (value === "" && got.owner !== null && offersAddRow(rows.length, limit)) {
            setNeedsText(true);
            setFresh(raw);
            return null;
        }
        setNeedsText(false);
        setFresh("");
        if (value === "" || !offersAddRow(rows.length, limit)) {
            return null;
        }
        const id: string = newObjectiveId();
        const owner: OwnerRecord | undefined = got.owner ?? undefined;
        setAdds((a) => [...a, { id, text: value, ...(owner ? { owner } : {}) }]);
        return { change: "add", id, text: value, ...(owner ? { owner } : {}) };
    };

    const confirmRemove = (id: string): void => {
        setRemoving(null);
        setAnnounce("Objective removed");
        enqueue({ change: "remove", id });
    };

    const retry = (): void => {
        setFailed(null);
        queue.resume();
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
                        <OwnerField
                            fieldId={`${sprint}-${o.id}`}
                            data-objective={o.id}
                            maxLength={OBJECTIVE_CAP}
                            aria-label={`Objective ${i + 1} for ${sprintName}`}
                            value={drafts[o.id] !== undefined ? o.text : withToken(o.text, shown(o.owner))}
                            previous={shown(o.owner)?.handle}
                            source={source}
                            onValue={(value: string) => {
                                setNeedsText(false);
                                setDrafts((d) => ({ ...d, [o.id]: value }));
                            }}
                            onKeyDown={(e: KeyboardEvent) => {
                                if (e.key === "Enter") {
                                    e.preventDefault();
                                    (e.currentTarget as HTMLInputElement).blur();
                                } else if (e.altKey && !e.shiftKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    moveRow(o.id, i + (e.key === "ArrowUp" ? -1 : 1));
                                }
                            }}
                            onCommit={(value: string, picked: PeopleEntry | null) => commitRow(o, value, picked)}
                        />
                        {removing === o.id ? (
                            <span class="rd-band__objective-confirm rd-text-small" role="group" aria-label={`Remove objective ${i + 1}?`}>
                                <span>Remove this objective?</span>
                                <button type="button" class="rd-btn rd-btn--sm" data-objective-confirm={o.id} onClick={() => confirmRemove(o.id)}>
                                    Remove
                                </button>
                                <button
                                    type="button"
                                    class="rd-btn rd-btn--sm"
                                    autoFocus
                                    onClick={() => setRemoving(null)}
                                    onKeyDown={(e: KeyboardEvent) => e.key === "Escape" && setRemoving(null)}
                                >
                                    Keep
                                </button>
                            </span>
                        ) : (
                            list.some((x: Objective) => x.id === o.id) && (
                                <button
                                    type="button"
                                    class="rd-icon-btn rd-band__objective-remove"
                                    data-objective-remove={o.id}
                                    aria-label={`Remove objective ${i + 1} for ${sprintName}`}
                                    title="Remove objective"
                                    onClick={() => setRemoving(o.id)}
                                >
                                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                        <path d="M2.5 4h11M6 4V2.5h4V4M4 4l.7 9.5h6.6L12 4M6.5 7v4M9.5 7v4" />
                                    </svg>
                                </button>
                            )
                        )}
                    </li>
                ))}
                {!atLimit && (
                    <li class="rd-band__objective rd-band__objective--add">
                        <span class="rd-band__rank rd-text-small" aria-hidden="true">{`${rows.length + 1}.`}</span>
                        <OwnerField
                            fieldId={`${sprint}-new`}
                            inputRef={addField}
                            maxLength={OBJECTIVE_CAP}
                            placeholder="Add objective"
                            aria-label={`New objective for ${sprintName}`}
                            value={fresh}
                            source={source}
                            onValue={(value: string) => {
                                setNeedsText(false);
                                setFresh(value);
                            }}
                            onKeyDown={(e: KeyboardEvent) => {
                                if (e.key === "Enter") {
                                    e.preventDefault();
                                    (e.currentTarget as HTMLInputElement).blur();
                                }
                            }}
                            onCommit={commitAdd}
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
            {needsText && (
                <p class="rd-band__goal-state rd-text-small" role="alert" data-objectives-needs-text="">
                    {NEEDS_TEXT}
                </p>
            )}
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
