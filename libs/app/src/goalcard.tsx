// The goal on a sprint card (story #103, D5, D6, D7, D8). A goal editor gets a one-line goal field
// that saves when the lead leaves it. Everyone else sees the goal as plain text (G14).
import type { VNode } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { GitHubGateway } from "./gateway.ts";
import type { Repo } from "./repo.tsx";
import type { CardQueue } from "./cardqueue.ts";
import { CAUSE_TEXT, GOAL_CAP, MULTIPLE_OBJECTIVES_GOAL, normalizeGoal, saveGoal, type GoalCause } from "./goals.ts";

export interface SprintGoalProps {
    gateway: GitHubGateway;
    repo: Repo;
    sprint: string;
    sprintName: string;
    // The goal the Grooming sync returned, or "" when the sprint has none.
    saved: string;
    mayEdit: boolean;
    // The card's one queue of saves, shared with its objectives (D6, G24).
    queue: CardQueue;
    // Hears each goal the store confirmed, also after the card went away.
    onSaved?: (text: string) => void;
    // Set to a function that saves the "(Multiple objectives)" goal when the sprint has no goal.
    fillEmpty?: { current: (() => void) | null };
}

type SaveState = { kind: "idle" } | { kind: "saving" } | { kind: "failed"; cause: GoalCause };

export function SprintGoal(props: SprintGoalProps): VNode | null {
    // Text is rendered as text only, so markup in a goal is never read as markup (G8).
    if (!props.mayEdit) {
        return props.saved === "" ? null : <p class="rd-band__goal">{props.saved}</p>;
    }
    return <GoalField {...props} />;
}

function GoalField({ gateway, repo, sprint, sprintName, saved, queue, onSaved, fillEmpty }: SprintGoalProps): VNode {
    const [text, setText] = useState<string>(saved);
    const [state, setState] = useState<SaveState>({ kind: "idle" });
    // The last goal the store holds, the text waiting in the card's queue, and whether a goal save
    // is in flight. The queue holds at most one goal save, the latest text (D6, G24).
    const stored = useRef<string>(saved);
    const queued = useRef<string | null>(null);
    const inFlight = useRef<boolean>(false);
    // Whether the goal save waiting or in flight is the automatic one.
    const filling = useRef<boolean>(false);
    const mounted = useRef<boolean>(true);
    useEffect(
        () => () => {
            mounted.current = false;
        },
        [],
    );

    // A fresh answer replaces the goal shown, unless the lead has typed or saved something newer.
    useEffect(() => {
        if (saved !== stored.current && text === stored.current && !inFlight.current && queued.current === null) {
            stored.current = saved;
            setText(saved);
        }
    }, [saved]);

    // A save keeps going after the card goes away, so it lands on its own repository and sprint,
    // but its result is never shown on another page (G12, G31).
    const enqueue = (value: string, ifEmpty: boolean = false): void => {
        queued.current = value;
        filling.current = ifEmpty;
        queue.push({
            key: "goal",
            run: async () => {
                inFlight.current = true;
                if (queued.current === value) {
                    queued.current = null;
                }
                if (mounted.current) {
                    setState({ kind: "saving" });
                }
                const result = await saveGoal(gateway, repo, sprint, value, ifEmpty);
                inFlight.current = false;
                if (result.ok) {
                    stored.current = result.text;
                    onSaved?.(result.text);
                    // Text the lead typed, or a goal save made since, wins over the automatic goal.
                    if (ifEmpty && queued.current === null) {
                        filling.current = false;
                        if (mounted.current) {
                            setText((t: string) => (t === "" ? result.text : t));
                        }
                    }
                }
                if (mounted.current) {
                    setState(result.ok ? { kind: "idle" } : { kind: "failed", cause: result.cause });
                }
                return result.ok;
            },
        });
    };

    const commit = (raw: string): void => {
        const value: string = normalizeGoal(raw);
        setText(value);
        // Passing through the empty field does not cancel the automatic goal.
        if (value === "" && filling.current) {
            return;
        }
        // After a failed save the queue still holds the old text, so the new text replaces it. While a
        // goal save is in flight the store may soon hold other text, so the text left here goes after it.
        if (value === stored.current && queued.current === null && !inFlight.current && state.kind !== "failed") {
            setState({ kind: "idle" });
            return;
        }
        enqueue(value);
    };

    if (fillEmpty) {
        fillEmpty.current = () => {
            if (text === "" && stored.current === "" && queued.current === null && !inFlight.current && !filling.current) {
                enqueue(MULTIPLE_OBJECTIVES_GOAL, true);
            }
        };
    }

    const retry = (): void => {
        queue.resume();
    };

    return (
        <div class="rd-band__goal-edit">
            <textarea
                class="rd-input rd-input--inline rd-band__goal-field"
                rows={1}
                maxLength={GOAL_CAP}
                placeholder="Set sprint goal"
                aria-label={`Sprint goal for ${sprintName}`}
                value={text}
                onInput={(e) => setText((e.currentTarget as HTMLTextAreaElement).value)}
                onKeyDown={(e) => {
                    if (e.key === "Enter") {
                        e.preventDefault();
                        (e.currentTarget as HTMLTextAreaElement).blur();
                    }
                }}
                onBlur={(e) => commit((e.currentTarget as HTMLTextAreaElement).value)}
            />
            {state.kind === "saving" && (
                <span class="rd-band__goal-state rd-text-small" role="status">
                    Saving
                </span>
            )}
            {state.kind === "failed" && (
                <div class="rd-band__goal-failed">
                    <p class="rd-band__goal-state rd-text-small" role="alert">
                        {`Not saved. ${CAUSE_TEXT[state.cause]}`}
                    </p>
                    <button type="button" class="rd-btn rd-btn--sm" onClick={retry}>
                        Try again
                    </button>
                </div>
            )}
        </div>
    );
}
