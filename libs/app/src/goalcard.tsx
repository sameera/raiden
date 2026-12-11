// The goal on a sprint card (story #103, D5, D6, D7, D8). A goal editor gets a one-line goal field
// that saves when the lead leaves it. Everyone else sees the goal as plain text (G14).
import type { VNode } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { CardQueue } from "./cardqueue.ts";
import type { GitHubGateway } from "./gateway.ts";
import type { Repo } from "./repo.tsx";
import { CAUSE_TEXT, GOAL_CAP, normalizeGoal, saveGoal, type GoalCause } from "./goals.ts";

interface SprintGoalProps {
    gateway: GitHubGateway;
    repo: Repo;
    sprint: string;
    sprintName: string;
    // The goal the Grooming sync returned, or "" when the sprint has none.
    saved: string;
    mayEdit: boolean;
    // Hears each goal the store confirmed, also after the card went away.
    onSaved?: (text: string) => void;
    // The card's write queue, shared with the objectives (D6). A card without one keeps its own.
    queue?: CardQueue;
}

type SaveState = { kind: "idle" } | { kind: "saving" } | { kind: "failed"; cause: GoalCause };

export function SprintGoal(props: SprintGoalProps): VNode | null {
    // Text is rendered as text only, so markup in a goal is never read as markup (G8).
    if (!props.mayEdit) {
        return props.saved === "" ? null : <p class="rd-band__goal">{props.saved}</p>;
    }
    return <GoalField {...props} />;
}

function GoalField({ gateway, repo, sprint, sprintName, saved, onSaved, queue: shared }: SprintGoalProps): VNode {
    const [text, setText] = useState<string>(saved);
    const [state, setState] = useState<SaveState>({ kind: "idle" });
    // The last goal the store holds, the last value the editor queued, and how many goal writes wait
    // in the card's queue, which holds one write at a time for the goal and the objectives (D6).
    const stored = useRef<string>(saved);
    const intended = useRef<string>(saved);
    const pending = useRef<number>(0);
    // The write that has not started yet. A newer text replaces its value, so the last text left in
    // the field is the one stored (G28).
    const waiting = useRef<{ value: string } | null>(null);
    const own = useRef<CardQueue>(shared ?? new CardQueue());
    const cardQueue: CardQueue = shared ?? own.current;
    const mounted = useRef<boolean>(true);
    useEffect(
        () => () => {
            mounted.current = false;
        },
        [],
    );

    // A fresh answer replaces the goal shown, unless the lead has typed or saved something newer.
    useEffect(() => {
        if (saved !== stored.current && text === stored.current && pending.current === 0) {
            stored.current = saved;
            intended.current = saved;
            setText(saved);
        }
    }, [saved]);

    // A write keeps going after the card goes away, so it lands on its own repository and sprint,
    // but its result is never shown on another page (G12).
    const send = (value: string): void => {
        intended.current = value;
        setState({ kind: "saving" });
        if (waiting.current !== null) {
            waiting.current.value = value;
            return;
        }
        pending.current += 1;
        const entry: { value: string } = { value };
        waiting.current = entry;
        cardQueue.push(async (): Promise<boolean> => {
            if (waiting.current === entry) {
                waiting.current = null;
            }
            const value: string = entry.value;
            const result = await saveGoal(gateway, repo, sprint, value);
            if (result.ok) {
                pending.current -= 1;
                stored.current = value;
                onSaved?.(value);
                if (mounted.current && pending.current === 0) {
                    setState({ kind: "idle" });
                }
                return true;
            }
            if (mounted.current) {
                setState({ kind: "failed", cause: result.cause });
            }
            return false;
        });
    };

    const commit = (raw: string): void => {
        const value: string = normalizeGoal(raw);
        setText(value);
        if (value === intended.current) {
            if (pending.current === 0) {
                setState({ kind: "idle" });
            }
            return;
        }
        send(value);
    };

    const retry = (): void => {
        setState({ kind: "saving" });
        cardQueue.retry();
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
