// The Timeline page (epic #264, story #273). It loads what Grooming loads, through the same
// request, each time it opens, on Try again and when the repository changes. It keeps no copy and
// writes nothing (D1, D2). It shows milestones on a sprint axis.
import type { VNode } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { syncGrooming, type Milestone, type Objective, type SyncLoad } from "./groomingsync.ts";
import { LoadStatus, type LiveSource, type LoadState } from "./livebacklog.tsx";
import { formatDate } from "./bands.tsx";
import { useRepo, type Repo } from "./repo.tsx";
import { currentSprint, localToday } from "./progress.ts";
import { layout, placement, sprintBlock, statuses, statusText, todayColumn, type Layout, type Placement, type Status } from "./timelinelogic.ts";

interface TimelineProps {
    live: LiveSource;
    // Selects the Grooming page.
    onOpenGrooming: () => void;
    // Today's local calendar date; the page's own clock when not given.
    today?: string;
}

// The load for the current repository and person. An answer kept for an earlier repository,
// person or attempt reads as loading (G2).
function useTimelineLoad(live: LiveSource, repo: Repo | null, attempt: number): SyncLoad | null {
    const key: string = JSON.stringify([live.login, repo?.owner, repo?.name, repo?.url, attempt]);
    const [state, setState] = useState<{ key: string; load: SyncLoad } | null>(null);
    useEffect(() => {
        if (!repo) {
            return;
        }
        let active = true;
        void syncGrooming(live.gateway, repo).then((load: SyncLoad) => {
            if (active) {
                setState({ key, load });
            }
        });
        return () => {
            active = false;
        };
    }, [live.gateway, key]);
    return state !== null && state.key === key ? state.load : null;
}

function MilestoneLine({ milestone, due, status }: { milestone: Milestone; due: string; status: Status | undefined }): VNode {
    return (
        <li class="rd-tl-list__item" data-milestone={milestone.number}>
            <span class="rd-tl-list__title">{milestone.title}</span>
            {status && <span class="rd-tl-status rd-text-small">{statusText(status)}</span>}
            <span class="rd-tl-due rd-text-small">{`Due ${formatDate(due)}`}</span>
        </li>
    );
}

function SprintBlockView({ goal, objectives, now }: { goal: string; objectives: Objective[]; now: boolean }): VNode {
    const b = sprintBlock(goal, objectives);
    return (
        <div class="rd-tl-sprint__body">
            {now && <span class="rd-tl-sprint__now rd-text-small">Now</span>}
            {b.goal !== "" && <span class="rd-tl-sprint__goal">{b.goal}</span>}
            {b.shown.length > 0 && (
                <ol class="rd-tl-sprint__objectives rd-text-small">
                    {b.shown.map((o) => (
                        <li class="rd-tl-sprint__objective">{o.text}</li>
                    ))}
                </ol>
            )}
            {b.more > 0 && <span class="rd-tl-sprint__more rd-text-small">{`${b.more} more`}</span>}
            {b.empty && <span class="rd-tl-sprint__empty rd-text-small">No objectives set</span>}
        </div>
    );
}

function Axis({ lay, place, today, current, goals, objectives }: { lay: Layout; place: Placement; today: string; current: ReturnType<typeof currentSprint>; goals: Record<string, string>; objectives: Record<string, Objective[]> }): VNode {
    const line = useRef<HTMLDivElement>(null);
    const status: Map<string, Status> = statuses(place, today, current);
    const columns: number = lay.range.length;
    const at: number = todayColumn(lay.range, today, current);
    const toToday = (): void => line.current?.scrollIntoView?.({ inline: "center", block: "nearest", behavior: "smooth" });
    useLayoutEffect(() => {
        line.current?.scrollIntoView?.({ inline: "center", block: "nearest" });
    }, []);
    return (
        <div class="rd-tl">
            <div class="rd-tl__bar">
                <button type="button" class="rd-btn rd-btn--sm rd-tl__today" onClick={toToday}>
                    Today
                </button>
            </div>
            <div class="rd-tl__scroll">
                <div class="rd-tl__axis" style={{ "--rd-tl-columns": String(columns) }}>
                    <div class="rd-tl__line" ref={line} data-today={today} style={{ left: `${(at / columns) * 100}%` }} aria-hidden="true" />
                    <div class="rd-tl__lane rd-tl__lane--milestones">
                        {lay.noMilestone && (
                            <div class="rd-tl-nomilestone rd-text-small" style={{ gridColumn: `${lay.noMilestone.first + 1} / ${lay.noMilestone.last + 2}` }}>
                                No milestone
                            </div>
                        )}
                        {lay.blocks.map((b) => {
                            const st: Status | undefined = status.get(b.milestone.id);
                            return (
                                <div
                                    class="rd-tl-milestone"
                                    data-milestone={b.milestone.number}
                                    style={{ gridColumn: `${b.first + 1} / ${b.last + 2}` }}
                                >
                                    <span class="rd-tl-milestone__title">{b.milestone.title}</span>
                                    {st && <span class="rd-tl-status rd-text-small">{statusText(st)}</span>}
                                    <span class="rd-tl-due rd-text-small">{`Due ${formatDate(b.due)}`}</span>
                                    {b.milestone.description !== "" && <span class="rd-tl-milestone__desc rd-text-small">{b.milestone.description}</span>}
                                </div>
                            );
                        })}
                    </div>
                    <div class="rd-tl__lane rd-tl__lane--sprints">
                        {lay.range.map((s, i) => (
                            <div class={`rd-tl-column${current?.id === s.id ? " is-current" : ""}`} data-sprint={s.id} style={{ gridColumn: String(i + 1) }}>
                                <span class="rd-tl-column__name">{s.name}</span>
                                <span class="rd-tl-column__dates rd-text-small">{`${formatDate(s.start)} – ${formatDate(s.end)}`}</span>
                            </div>
                        ))}
                    </div>
                    <div class="rd-tl__lane rd-tl__lane--objectives">
                        {lay.range.map((s, i) => (
                            <div class={`rd-tl-sprint${current?.id === s.id ? " is-current" : ""}`} data-sprint={s.id} style={{ gridColumn: String(i + 1) }}>
                                <SprintBlockView goal={goals[s.id] ?? ""} objectives={objectives[s.id] ?? []} now={current?.id === s.id} />
                            </div>
                        ))}
                    </div>
                </div>
            </div>
            {lay.offAxis.length > 0 && (
                <ul class="rd-tl-list" aria-label="Milestones with no sprint in view">
                    {lay.offAxis.map(({ milestone, due }) => (
                        <MilestoneLine milestone={milestone} due={due} status={status.get(milestone.id)} />
                    ))}
                </ul>
            )}
        </div>
    );
}

export function TimelinePage({ live, onOpenGrooming, today: fixedToday }: TimelineProps): VNode {
    const repo: Repo | null = useRepo();
    const [attempt, setAttempt] = useState<number>(0);
    const load: SyncLoad | null = useTimelineLoad(live, repo, attempt);
    const state: LoadState = load === null ? null : load.ok ? { ok: true, issues: [], hidden: 0 } : { ok: false, cause: load.cause };
    const today: string = fixedToday ?? localToday();
    let body: VNode | null = null;
    if (load?.ok) {
        const current = currentSprint(load.sprints, today);
        const lay: Layout = layout(load.sprints, load.milestones, today, current);
        const place: Placement = placement(load.sprints, load.milestones);
        const empty: boolean = lay.range.length === 0 || place.dated.length === 0;
        body = (
            <>
                {empty ? (
                    <div class="rd-tl-empty">
                        <p class="rd-text-small">No open milestone has a due date, or the repository has no sprints, so there is nothing to place on the axis.</p>
                        <button type="button" class="rd-btn" onClick={onOpenGrooming}>
                            Open Grooming
                        </button>
                    </div>
                ) : (
                    <Axis lay={lay} place={place} today={today} current={current} goals={load.goals} objectives={load.objectives} />
                )}
                {lay.undated.length > 0 && (
                    <section class="rd-tl-undated" aria-label="Milestones without a due date">
                        <p class="rd-text-small">Set a due date in GitHub to place these milestones on the axis.</p>
                        <ul class="rd-tl-list">
                            {lay.undated.map((m) => (
                                <li class="rd-tl-list__item" data-milestone={m.number}>
                                    <span class="rd-tl-list__title">{m.title}</span>
                                </li>
                            ))}
                        </ul>
                    </section>
                )}
            </>
        );
    }
    return (
        <section class="rd-page rd-timeline" aria-labelledby="rd-timeline-title">
            <header class="rd-groom__header">
                <div>
                    <div class="rd-text-axis rd-groom__eyebrow">{repo ? `Timeline · ${repo.owner}/${repo.name}` : "Timeline"}</div>
                    <h1 class="rd-text-view-title" id="rd-timeline-title">
                        Timeline
                    </h1>
                </div>
            </header>
            <LoadStatus state={state} onRetry={() => setAttempt(attempt + 1)} />
            {body}
        </section>
    );
}
