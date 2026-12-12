// The Timeline page (epic #264, story #273). It loads what Grooming loads, through the same
// request, each time it opens, on Try again and when the repository changes. It keeps no copy and
// writes nothing (D1, D2). It shows milestones on a sprint axis.
import type { VNode } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { repoPage } from "./links.tsx";
import { syncGrooming, type Milestone, type Objective, type Sprint, type SyncLoad } from "./groomingsync.ts";
import { LoadStatus, type LiveSource, type LoadState } from "./livebacklog.tsx";
import { formatDate } from "./bands.tsx";
import { OwnerTag, usePeopleCopy } from "./ownerdisplay.tsx";
import type { PeopleCopy } from "./peoplecopy.ts";
import { useRepo, type Repo } from "./repo.tsx";
import { currentSprint, localToday } from "./progress.ts";
import { focusOrder, layout, milestoneCard, narrowList, placement, sprintBlock, sprintCard, statuses, statusText, todayColumn, type LaneBlock, type Layout, type Placement, type Status } from "./timelinelogic.ts";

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
            {status && <span class="rd-tl-status rd-text-small">{statusText(status, formatDate)}</span>}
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

const CARD_ID = "rd-tl-card";

// Below this window width the list replaces the axis (D9): the sidebar overlay's breakpoint.
const NARROW_BELOW = 760;

function useNarrow(): boolean {
    const [narrow, setNarrow] = useState<boolean>(window.innerWidth < NARROW_BELOW);
    useEffect(() => {
        const update = (): void => setNarrow(window.innerWidth < NARROW_BELOW);
        update();
        window.addEventListener("resize", update);
        return () => window.removeEventListener("resize", update);
    }, []);
    return narrow;
}

function ListSprint({ sprint, goal, objectives, now, copy }: { sprint: Sprint; goal: string; objectives: Objective[]; now: boolean; copy: PeopleCopy | null }): VNode {
    const g: string = goal.trim();
    return (
        <li class={`rd-tl-narrow__sprint${now ? " is-current" : ""}`} data-sprint={sprint.id}>
            <span class="rd-tl-narrow__name">{sprint.name}</span>
            <span class="rd-tl-narrow__dates rd-text-small">{`${formatDate(sprint.start)} – ${formatDate(sprint.end)}`}</span>
            {now && <span class="rd-tl-sprint__now rd-text-small">Now</span>}
            {g !== "" && <span class="rd-tl-sprint__goal">{g}</span>}
            {objectives.length > 0 && (
                <ol class="rd-tl-narrow__objectives rd-text-small">
                    {objectives.map((o) => (
                        <li>
                            {o.text}
                            <OwnerTag owner={o.owner} copy={copy} />
                        </li>
                    ))}
                </ol>
            )}
            {g === "" && objectives.length === 0 && <span class="rd-tl-sprint__empty rd-text-small">No objectives set</span>}
        </li>
    );
}

// The list that replaces the axis in a narrow window (D9, G28, G29).
function NarrowView({ load, today, current, copy }: { copy: PeopleCopy | null; load: Extract<SyncLoad, { ok: true }>; today: string; current: ReturnType<typeof currentSprint> }): VNode {
    const list = narrowList(load.sprints, load.milestones, today, current);
    const place: Placement = placement(load.sprints, load.milestones, true);
    const status: Map<string, Status> = statuses(place, today, current);
    const sprintItem = (s: Sprint): VNode => <ListSprint sprint={s} goal={load.goals[s.id] ?? ""} objectives={load.objectives[s.id] ?? []} now={current?.id === s.id} copy={copy} />;
    return (
        <ul class="rd-tl-narrow">
            {list.milestones.map(({ milestone, due, sprints }) => {
                const st: Status | undefined = status.get(milestone.id);
                return (
                    <li class={`rd-tl-narrow__milestone${st?.kind === "overdue" ? " is-overdue" : ""}`} data-milestone={milestone.number}>
                        <span class="rd-tl-list__title">{milestone.title}</span>
                        {st && <span class="rd-tl-status rd-text-small">{statusText(st, formatDate)}</span>}
                        <span class="rd-tl-due rd-text-small">{`Due ${formatDate(due)}`}</span>
                        {milestone.description !== "" && <span class="rd-tl-milestone__desc rd-text-small">{milestone.description}</span>}
                        <ul class="rd-tl-narrow__sprints">{sprints.map(sprintItem)}</ul>
                    </li>
                );
            })}
            {list.loose.length > 0 && (
                <li class="rd-tl-narrow__milestone" data-group="none">
                    <span class="rd-tl-list__title">No milestone</span>
                    <ul class="rd-tl-narrow__sprints">{list.loose.map(sprintItem)}</ul>
                </li>
            )}
            {list.undated.length > 0 && (
                <li class="rd-tl-narrow__milestone" data-group="undated">
                    <p class="rd-text-small">Set a due date in GitHub to place these milestones on the axis.</p>
                    <ul class="rd-tl-list">
                        {list.undated.map((m) => (
                            <li class="rd-tl-list__item" data-milestone={m.number}>
                                <span class="rd-tl-list__title">{m.title}</span>
                            </li>
                        ))}
                    </ul>
                </li>
            )}
        </ul>
    );
}

// Where the open card sits, relative to the page's own box, and which block opened it.
interface OpenCard {
    key: string;
    left: number;
    top: number;
}

function CardBody({ open, lay, place, status, goals, objectives, copy }: { copy: PeopleCopy | null; open: string; lay: Layout; place: Placement; status: Map<string, Status>; goals: Record<string, string>; objectives: Record<string, Objective[]> }): VNode | null {
    const [kind, id] = [open.slice(0, 1), open.slice(2)];
    if (kind === "m") {
        const b: LaneBlock | undefined = lay.blocks.find((x) => x.milestone.id === id);
        if (!b) {
            return null;
        }
        const c = milestoneCard(place.under.get(id) ?? [], goals, objectives);
        const st: Status | undefined = status.get(id);
        return (
            <>
                <strong class="rd-tl-card__title">{b.milestone.title}</strong>
                {b.milestone.description !== "" && <span class="rd-tl-card__text">{b.milestone.description}</span>}
                <span class="rd-text-small">{`Due ${formatDate(b.due)}`}</span>
                {st && <span class="rd-text-small">{statusText(st, formatDate)}</span>}
                <span class="rd-text-small">{`${c.count} ${c.count === 1 ? "sprint" : "sprints"}`}</span>
                <ul class="rd-tl-card__list rd-text-small">
                    {c.sprints.map((s) => (
                        <li>{s.summary === "" ? s.name : `${s.name}: ${s.summary}`}</li>
                    ))}
                </ul>
            </>
        );
    }
    const s = lay.range.find((x) => x.id === id);
    if (!s) {
        return null;
    }
    const owner = place.dated.find((d) => place.under.get(d.milestone.id)!.some((x) => x.id === id)) ?? null;
    const c = sprintCard(s, goals[id] ?? "", objectives[id] ?? [], owner);
    return (
        <>
            <strong class="rd-tl-card__title">{c.name}</strong>
            <span class="rd-text-small">{`${formatDate(c.start)} – ${formatDate(c.end)}`}</span>
            {c.goal !== "" && <span class="rd-tl-card__text">{c.goal}</span>}
            {c.objectives.length > 0 && (
                <ol class="rd-tl-card__list rd-text-small">
                    {c.objectives.map((o, i) => (
                        <li class="rd-tl-card__text">
                            {o}
                            <OwnerTag owner={objectives[id]?.[i]?.owner} copy={copy} />
                        </li>
                    ))}
                </ol>
            )}
            <span class="rd-text-small">{c.milestone ? `${c.milestone.title}, due ${formatDate(c.milestone.due)}` : "No milestone"}</span>
        </>
    );
}

function Axis({ lay, place, today, current, goals, objectives, showDelivered, onShowDelivered, copy }: { copy: PeopleCopy | null; showDelivered: boolean; onShowDelivered: (on: boolean) => void; lay: Layout; place: Placement; today: string; current: ReturnType<typeof currentSprint>; goals: Record<string, string>; objectives: Record<string, Objective[]> }): VNode {
    const repo: Repo | null = useRepo();
    const line = useRef<HTMLDivElement>(null);
    const box = useRef<HTMLDivElement>(null);
    // The card is found through a ref: both hosts mount the app in a shadow root, which a
    // document lookup by id cannot see into (G24).
    const cardEl = useRef<HTMLDivElement>(null);
    const [open, setOpen] = useState<OpenCard | null>(null);
    const status: Map<string, Status> = statuses(place, today, current);
    const columns: number = lay.range.length;
    const at: number = todayColumn(lay.range, today, current);
    const toToday = (): void => line.current?.scrollIntoView?.({ inline: "center", block: "nearest", behavior: "smooth" });
    useLayoutEffect(() => {
        line.current?.scrollIntoView?.({ inline: "center", block: "nearest" });
    }, []);
    // A layout effect runs at once, so no frame callback is left behind when the host unmounts.
    useLayoutEffect(() => {
        if (open === null) {
            return;
        }
        const onKey = (e: KeyboardEvent): void => {
            if (e.key === "Escape") {
                setOpen(null);
            }
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [open !== null]);
    // The card opens under its block (D8). The page keeps no other card state.
    const show = (key: string, el: HTMLElement): void => {
        const b: DOMRect = el.getBoundingClientRect();
        const p: DOMRect | undefined = box.current?.getBoundingClientRect();
        setOpen({ key, left: Math.max(0, b.left - (p?.left ?? 0)), top: b.bottom - (p?.top ?? 0) });
    };
    const hide = (key: string, e?: { relatedTarget: EventTarget | null }): void => {
        const to: Node | null = (e?.relatedTarget ?? null) as Node | null;
        if (to !== null && cardEl.current?.contains(to)) {
            return;
        }
        setOpen((cur) => (cur?.key === key ? null : cur));
    };
    const handlers = (key: string) => ({
        "data-stop": key,
        "aria-describedby": open?.key === key ? CARD_ID : undefined,
        onMouseEnter: (e: MouseEvent) => show(key, e.currentTarget as HTMLElement),
        onMouseLeave: (e: MouseEvent) => hide(key, e),
        onFocus: (e: FocusEvent) => show(key, e.currentTarget as HTMLElement),
        onBlur: () => hide(key),
    });
    const blockOf: Map<string, LaneBlock> = new Map(lay.blocks.map((b) => [b.milestone.id, b]));
    const milestoneBlock = (b: LaneBlock): VNode => {
        const st: Status | undefined = status.get(b.milestone.id);
        const href: string | null = repoPage(repo?.url, `milestone/${b.milestone.number}`);
        const inner: VNode = (
            <>
                <span class="rd-tl-milestone__title">{b.milestone.title}</span>
                {st && <span class="rd-tl-status rd-text-small">{statusText(st, formatDate)}</span>}
                <span class="rd-tl-due rd-text-small">{`Due ${formatDate(b.due)}`}</span>
                {b.milestone.description !== "" && <span class="rd-tl-milestone__desc rd-text-small">{b.milestone.description}</span>}
            </>
        );
        const props = { class: "rd-tl-milestone", "data-milestone": b.milestone.number, style: { gridColumn: `${b.first + 1} / ${b.last + 2}`, gridRow: 1 }, ...handlers(`m:${b.milestone.id}`) };
        return href === null ? (
            <div tabIndex={0} {...props}>
                {inner}
            </div>
        ) : (
            // The click stays inside Raiden, as ExternalLink keeps it (G26).
            <a href={href} target="_blank" rel="noopener noreferrer" draggable={false} onClick={(e: MouseEvent) => e.stopPropagation()} {...props}>
                {inner}
            </a>
        );
    };
    const sprintBlockEl = (i: number): VNode => {
        const s = lay.range[i]!;
        return (
            <div tabIndex={0} class={`rd-tl-sprint${current?.id === s.id ? " is-current" : ""}`} data-sprint={s.id} style={{ gridColumn: String(i + 1), gridRow: 3 }} {...handlers(`s:${s.id}`)}>
                <SprintBlockView goal={goals[s.id] ?? ""} objectives={objectives[s.id] ?? []} now={current?.id === s.id} />
            </div>
        );
    };
    const index: Map<string, number> = new Map(lay.range.map((s, i) => [s.id, i]));
    return (
        <div class="rd-tl" ref={box}>
            <div class="rd-tl__bar">
                <button type="button" class="rd-btn rd-btn--sm rd-tl__today" onClick={toToday}>
                    Today
                </button>
                <label class="rd-switch rd-tl__delivered">
                    <input type="checkbox" role="switch" class="rd-switch__input" checked={showDelivered} onChange={(e) => onShowDelivered((e.currentTarget as HTMLInputElement).checked)} />
                    Show delivered milestones
                </label>
            </div>
            <div class="rd-tl__scroll" onScroll={() => setOpen(null)}>
                <div class="rd-tl__axis" style={{ "--rd-tl-columns": String(columns) }}>
                    <div class="rd-tl__line" ref={line} data-today={today} style={{ left: `${(at / columns) * 100}%` }} aria-hidden="true" />
                    {lay.noMilestone && (
                        <div class="rd-tl-nomilestone rd-text-small" style={{ gridColumn: `${lay.noMilestone.first + 1} / ${lay.noMilestone.last + 2}`, gridRow: 1 }}>
                            No milestone
                        </div>
                    )}
                    {lay.range.map((s, i) => (
                        <div class={`rd-tl-column${current?.id === s.id ? " is-current" : ""}`} data-sprint={s.id} style={{ gridColumn: String(i + 1), gridRow: 2 }}>
                            <span class="rd-tl-column__name">{s.name}</span>
                            <span class="rd-tl-column__dates rd-text-small">{`${formatDate(s.start)} – ${formatDate(s.end)}`}</span>
                        </div>
                    ))}
                    {focusOrder(lay).map((f) => (f.kind === "milestone" ? milestoneBlock(blockOf.get(f.id)!) : sprintBlockEl(index.get(f.id)!)))}
                </div>
            </div>
            {open && (
                <div
                    class="rd-tl-card"
                    id={CARD_ID}
                    ref={cardEl}
                    role="tooltip"
                    style={{ left: `${open.left}px`, top: `${open.top}px` }}
                    onMouseLeave={(e: MouseEvent) => {
                        const to = e.relatedTarget as Element | null;
                        if (to === null || to.closest?.(`[data-stop="${open.key}"]`) === null) {
                            setOpen(null);
                        }
                    }}
                >
                    <CardBody open={open.key} lay={lay} place={place} status={status} goals={goals} objectives={objectives} copy={copy} />
                </div>
            )}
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
    // Off each time the page opens, and kept nowhere (G12).
    const [showDelivered, setShowDelivered] = useState<boolean>(false);
    const load: SyncLoad | null = useTimelineLoad(live, repo, attempt);
    const copy: PeopleCopy | null = usePeopleCopy(live.login, repo);
    const narrow: boolean = useNarrow();
    const state: LoadState = load === null ? null : load.ok ? { ok: true, issues: [], hidden: 0 } : { ok: false, cause: load.cause };
    const today: string = fixedToday ?? localToday();
    let body: VNode | null = null;
    if (load?.ok) {
        const current = currentSprint(load.sprints, today);
        const lay: Layout = layout(load.sprints, load.milestones, today, current, showDelivered);
        const place: Placement = placement(load.sprints, load.milestones, true);
        // A closed milestone never keeps the empty state away (D7, G20).
        const empty: boolean = lay.range.length === 0 || !place.dated.some((d) => d.closed === null);
        body = (
            <>
                {empty ? (
                    <div class="rd-tl-empty">
                        <p class="rd-text-small">No open milestone has a due date, or the repository has no sprints, so there is nothing to place on the axis.</p>
                        <button type="button" class="rd-btn" onClick={onOpenGrooming}>
                            Open Grooming
                        </button>
                    </div>
                ) : narrow ? (
                    <NarrowView load={load} today={today} current={current} copy={copy} />
                ) : (
                    <Axis showDelivered={showDelivered} onShowDelivered={setShowDelivered} lay={lay} place={place} today={today} current={current} goals={load.goals} objectives={load.objectives} copy={copy} />
                )}
                {/* The narrow list holds its own undated group; beside the empty state it shows here (G19). */}
                {(!narrow || empty) && lay.undated.length > 0 && (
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
