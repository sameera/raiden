// The Timeline page (epic #264, story #273). It loads what Grooming loads, through the same
// request, each time it opens, on Try again and when the repository changes. It keeps no copy and
// writes nothing (D1, D2). It shows milestones and sprints on one sprint axis.
import type { VNode } from "preact";
import { Eyebrow } from "./eyebrow.tsx";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { repoPage } from "./links.tsx";
import { syncGrooming, type Milestone, type Objective, type Sprint, type SyncLoad } from "./groomingsync.ts";
import { LoadStatus, type LiveSource, type LoadState } from "./livebacklog.tsx";
import { shownHandle, usePeopleCopy } from "./ownerdisplay.tsx";
import type { OwnerRecord } from "./ownermenu.ts";
import type { PeopleCopy } from "./peoplecopy.ts";
import { useRepo, type Repo } from "./repo.tsx";
import { currentSprint, localToday } from "./progress.ts";
import { MilestoneIcon, TeamIcon } from "./icons.tsx";
import { blockShading, dateColumn, dayNumber, focusOrder, layout, milestoneCard, monthMarks, narrowList, placement, sprintBlock, statuses, statusText, todayColumn, type LaneBlock, type Layout, type Placement, type Status } from "./timelinelogic.ts";

interface TimelineProps {
    live: LiveSource;
    // Selects the Grooming page.
    onOpenGrooming: () => void;
    // Today's local calendar date; the page's own clock when not given.
    today?: string;
}

type Current = ReturnType<typeof currentSprint>;
type Fmt = (day: string) => string;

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

// A calendar date as "Dec 4". The year shows only for a date more than half a year from today,
// where the month alone could name two dates; the month row above the axis names the years.
function shortDate(today: string): Fmt {
    return (date: string): string =>
        new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC", ...(Math.abs(dayNumber(date) - dayNumber(today)) <= 180 ? {} : { year: "numeric" }) });
}

const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

function StatusPill({ status }: { status: Status | undefined }): VNode | null {
    if (!status) {
        return null;
    }
    const [tone, label]: [string, string] =
        status.kind === "delivered"
            ? [" rd-pill--done", "Delivered"]
            : status.kind === "overdue"
              ? [" rd-pill--danger", "Overdue"]
              : status.kind === "in-progress"
                ? [" rd-pill--brand", "In progress"]
                : status.kind === "next"
                  ? [" rd-pill--brand", "Next"]
                  : ["", "Planned"];
    return <span class={`rd-pill${tone}`}>{label}</span>;
}

// A milestone's one-line summary: its due date, its status in days and its sprints.
function whenLine(status: Status | undefined, due: string, sprints: Sprint[], fmt: Fmt): string {
    const n: string = count(sprints.length, "sprint", "sprints");
    if (status?.kind === "delivered") {
        return `Delivered ${fmt(status.closed)} · due ${fmt(due)} · ${n}`;
    }
    if (status?.kind === "overdue") {
        return `Due ${fmt(due)} · ${count(status.days, "day", "days")} overdue · ${n}`;
    }
    return `Due ${fmt(due)} · ${n}${sprints[0] ? `, from ${fmt(sprints[0].start)}` : ""}`;
}

const msClass = (status: Status | undefined): string => (status?.kind === "delivered" ? " rd-rm-ms--done" : status?.kind === "overdue" ? " rd-rm-ms--late" : "");

// An objective's owner: a team glyph or a person's initial, then the handle. The initial is drawn
// by CSS, so the owner's text stays the handle alone.
function Owner({ owner, copy }: { owner: OwnerRecord | undefined; copy: PeopleCopy | null }): VNode | null {
    if (!owner) {
        return null;
    }
    const handle: string = shownHandle(owner, copy);
    return (
        <span class="rd-rm-owner" data-owner="" title={owner.kind === "team" ? `Team @${handle}` : `@${handle}`}>
            {owner.kind === "team" ? <TeamIcon /> : <span class="rd-av" data-initial={handle.slice(0, 1)} aria-hidden="true" />}
            {`@${handle}`}
        </span>
    );
}

function Unscheduled({ undated, group }: { undated: Milestone[]; group?: string }): VNode {
    return (
        <section class="rd-rm-unsched" aria-label="Milestones without a due date" data-group={group}>
            <MilestoneIcon />
            <strong>No due date</strong>
            <span>Set a due date in GitHub to place these on the roadmap:</span>
            {undated.map((m) => (
                <span class="rd-rm-chip" data-milestone={m.number}>
                    <MilestoneIcon />
                    {m.title}
                </span>
            ))}
        </section>
    );
}

const CARD_ID = "rd-tl-card";
const CARD_WIDTH = 340;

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

function ObjectiveList({ objectives, copy }: { objectives: Objective[]; copy: PeopleCopy | null }): VNode {
    return (
        <ol class="rd-rm-objs">
            {objectives.map((o) => (
                <li class="rd-rm-obj">
                    <span class="rd-rm-obj__text">
                        <Owner owner={o.owner} copy={copy} />
                        {o.text}
                    </span>
                </li>
            ))}
        </ol>
    );
}

function ListSprint({ sprint, goal, objectives, now, copy }: { sprint: Sprint; goal: string; objectives: Objective[]; now: boolean; copy: PeopleCopy | null }): VNode {
    const g: string = goal.trim();
    const empty: boolean = g === "" && objectives.length === 0;
    return (
        <li class={[now ? "is-current" : "", empty ? "is-empty" : ""].filter(Boolean).join(" ")} data-sprint={sprint.id}>
            <span>{now ? `${sprint.name} · now` : sprint.name}</span>
            <div>
                {empty ? <strong>No objectives set</strong> : g !== "" && <strong>{g}</strong>}
                {objectives.length > 0 && <ObjectiveList objectives={objectives} copy={copy} />}
            </div>
        </li>
    );
}

// The list that replaces the axis in a narrow window (D9, G28, G29).
function NarrowView({ load, today, current, copy, fmt }: { copy: PeopleCopy | null; load: Extract<SyncLoad, { ok: true }>; today: string; current: Current; fmt: Fmt }): VNode {
    const list = narrowList(load.sprints, load.milestones, today, current, load.placements);
    const place: Placement = placement(load.sprints, load.milestones, load.placements, true);
    const status: Map<string, Status> = statuses(place, today, current);
    const sprintItem = (s: Sprint): VNode => <ListSprint sprint={s} goal={load.goals[s.id] ?? ""} objectives={load.objectives[s.id] ?? []} now={current?.id === s.id} copy={copy} />;
    return (
        <div class="rd-rm-list">
            {list.milestones.map(({ milestone, due, sprints }) => {
                const st: Status | undefined = status.get(milestone.id);
                return (
                    <div class={`rd-rm-lms${msClass(st)}`} data-milestone={milestone.number}>
                        <div class="rd-rm-ms__top">
                            <MilestoneIcon />
                            <span class="rd-rm-ms__name">{milestone.title}</span>
                            <StatusPill status={st} />
                        </div>
                        {milestone.description !== "" && <p class="rd-rm-ms__obj">{milestone.description}</p>}
                        <div class="rd-rm-ms__when">{whenLine(st, due, place.under.get(milestone.id) ?? [], fmt)}</div>
                        {sprints.length > 0 && <ol>{sprints.map(sprintItem)}</ol>}
                    </div>
                );
            })}
            {list.loose.length > 0 && (
                <div class="rd-rm-lms rd-rm-lms--none" data-group="none">
                    <div class="rd-rm-ms__top">
                        <span class="rd-rm-ms__name">No milestone</span>
                    </div>
                    <ol>{list.loose.map(sprintItem)}</ol>
                </div>
            )}
            {list.undated.length > 0 && <Unscheduled undated={list.undated} group="undated" />}
        </div>
    );
}

// Where the open card sits, relative to the timeline's box, and which block opened it.
interface OpenCard {
    key: string;
    left: number;
    top: number;
}

interface CardProps {
    copy: PeopleCopy | null;
    open: string;
    lay: Layout;
    place: Placement;
    status: Map<string, Status>;
    goals: Record<string, string>;
    objectives: Record<string, Objective[]>;
    current: Current;
    fmt: Fmt;
    linked: boolean;
}

// A block's focus key. A milestone's first block keeps the key `m:<id>`; a later block of the same
// milestone adds its first column, so every block is its own stop (epic #311, D10).
function stopKey(lay: Layout, b: LaneBlock): string {
    return lay.blocks.find((x) => x.milestone.id === b.milestone.id) === b ? `m:${b.milestone.id}` : `m:${b.milestone.id}@${b.first}`;
}

function CardBody({ open, lay, place, status, goals, objectives, copy, current, fmt, linked }: CardProps): VNode | null {
    const [kind, key] = [open.slice(0, 1), open.slice(2)];
    const id: string = kind === "m" && key.includes("@") ? key.slice(0, key.indexOf("@")) : key;
    if (kind === "m") {
        const b: LaneBlock | undefined = lay.blocks.find((x) => x.milestone.id === id);
        if (!b) {
            return null;
        }
        const under: Sprint[] = place.under.get(id) ?? [];
        const c = milestoneCard(under, goals, objectives);
        const st: Status | undefined = status.get(id);
        const span: string = under.length > 0 ? ` · ${fmt(under[0]!.start)} – ${fmt(under[under.length - 1]!.end)}` : "";
        return (
            <>
                <div class="rd-rm-card__top">
                    <MilestoneIcon />
                    <strong>{b.milestone.title}</strong>
                    <StatusPill status={st} />
                </div>
                {b.milestone.description !== "" && <p class="rd-rm-card__obj">{b.milestone.description}</p>}
                <dl class="rd-rm-card__dl">
                    <dt>Due</dt>
                    <dd>{fmt(b.due)}</dd>
                    <dt>Sprints</dt>
                    <dd>{`${count(c.count, "sprint", "sprints")}${span}`}</dd>
                    {st && (
                        <>
                            <dt>Status</dt>
                            <dd>{statusText(st, fmt)}</dd>
                        </>
                    )}
                </dl>
                {c.sprints.length > 0 && (
                    <ul class="rd-rm-card__sprints">
                        {c.sprints.map((s, i) => {
                            const n: number = objectives[under[i]!.id]?.length ?? 0;
                            const extra: boolean = n > ((goals[under[i]!.id] ?? "").trim() === "" ? 1 : 0);
                            return (
                                <li class={current?.id === under[i]!.id ? "is-current" : undefined}>
                                    <span>{s.name}</span>
                                    <span class="rd-rm-card__summary">
                                        {s.summary === "" ? <span class="rd-rm-card__muted">No objectives set</span> : s.summary}
                                        {extra && <span class="rd-rm-card__muted">{` · ${count(n, "objective", "objectives")}`}</span>}
                                    </span>
                                </li>
                            );
                        })}
                    </ul>
                )}
                {linked && <div class="rd-rm-card__foot">Opens the milestone on GitHub</div>}
            </>
        );
    }
    const s: Sprint | undefined = lay.range.find((x) => x.id === id);
    if (!s) {
        return null;
    }
    const owner = place.dated.find((d) => place.under.get(d.milestone.id)!.some((x) => x.id === id)) ?? null;
    const goal: string = (goals[id] ?? "").trim();
    const objs: Objective[] = objectives[id] ?? [];
    const toward: string = owner ? `toward ${owner.milestone.title}, due ${fmt(owner.due)}` : "no milestone";
    return (
        <>
            <div class="rd-rm-card__top">
                <strong>{s.name}</strong>
                <span class="rd-rm-card__dates">{`${fmt(s.start)} – ${fmt(s.end)}`}</span>
                {current?.id === id && <span class="rd-pill rd-pill--brand">Now</span>}
            </div>
            {goal !== "" && (
                <p class="rd-rm-card__goal">
                    <small>Sprint goal</small>
                    {goal}
                </p>
            )}
            {objs.length > 0 && (
                <ol class="rd-rm-objs">
                    {objs.map((o) => (
                        <li class="rd-rm-obj">
                            <span class="rd-rm-obj__text">{o.text}</span>
                            <Owner owner={o.owner} copy={copy} />
                        </li>
                    ))}
                </ol>
            )}
            <div class="rd-rm-card__foot">{`${objs.length > 0 ? `${count(objs.length, "objective", "objectives")} in rank order` : "No objectives set"} · ${toward}`}</div>
        </>
    );
}

interface AxisProps {
    copy: PeopleCopy | null;
    showDelivered: boolean;
    onShowDelivered: (on: boolean) => void;
    lay: Layout;
    place: Placement;
    today: string;
    current: Current;
    goals: Record<string, string>;
    objectives: Record<string, Objective[]>;
    fmt: Fmt;
}

function Axis({ lay, place, today, current, goals, objectives, showDelivered, onShowDelivered, copy, fmt }: AxisProps): VNode {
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
    const pct = (x: number): string => `${(x / columns) * 100}%`;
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
        const width: number = p?.width ?? 0;
        const left: number = Math.max(8, Math.min(b.left - (p?.left ?? 0) + 24, width - CARD_WIDTH - 8));
        setOpen({ key, left, top: b.bottom - (p?.top ?? 0) + 8 });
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
    const curAt: number = current ? lay.range.findIndex((s) => s.id === current.id) : -1;
    const blockOf: Map<number, LaneBlock> = new Map(lay.blocks.map((b) => [b.first, b]));
    const milestoneBlock = (b: LaneBlock): VNode => {
        const st: Status | undefined = status.get(b.milestone.id);
        const href: string | null = repoPage(repo?.url, `milestone/${b.milestone.number}`);
        const dueAt: number = dateColumn(lay.range, b.due);
        const shade = blockShading(b.first, b.last, dueAt, at, st?.kind ?? "planned");
        const inner: VNode = (
            <>
                {shade.elapsed > 0 && <span class="rd-rm-ms__elapsed" style={{ width: `${shade.elapsed * 100}%` }} />}
                {shade.over && <span class="rd-rm-ms__over" style={{ left: `${shade.over.left * 100}%`, width: `${shade.over.width * 100}%` }} />}
                <div class="rd-rm-ms__top">
                    <MilestoneIcon />
                    <span class="rd-rm-ms__name">{b.milestone.title}</span>
                    <StatusPill status={st} />
                </div>
                {b.milestone.description !== "" && <p class="rd-rm-ms__obj">{b.milestone.description}</p>}
                <div class="rd-rm-ms__when">{whenLine(st, b.due, place.under.get(b.milestone.id) ?? [], fmt)}</div>
            </>
        );
        const props = { class: `rd-rm-ms${msClass(st)}`, "data-milestone": b.milestone.number, style: { gridColumn: `${b.first + 1} / ${b.last + 2}`, gridRow: 1 }, ...handlers(stopKey(lay, b)) };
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
    // The due date's flag on the lane's top edge; a delivered milestone's flag marks its close day.
    const dueFlag = (b: LaneBlock): VNode | null => {
        // One flag for each milestone, whatever its number of blocks (epic #311, D10).
        if (lay.blocks.find((x) => x.milestone.id === b.milestone.id) !== b) {
            return null;
        }
        const st: Status | undefined = status.get(b.milestone.id);
        const day: string = st?.kind === "delivered" ? st.closed : b.due;
        const x: number = dateColumn(lay.range, day);
        if (day < lay.range[0]!.start || day > lay.range[columns - 1]!.end) {
            return null;
        }
        const tone: string = st?.kind === "overdue" ? " rd-rm-due--late" : st?.kind === "delivered" ? " rd-rm-due--done" : "";
        return <span class={`rd-rm-due${tone}`} style={{ left: pct(x) }} title={`Due ${fmt(b.due)}`} aria-hidden="true" />;
    };
    const sprintBlockEl = (i: number): VNode => {
        const s: Sprint = lay.range[i]!;
        const objs: Objective[] = objectives[s.id] ?? [];
        const b = sprintBlock(goals[s.id] ?? "", objs);
        const now: boolean = current?.id === s.id;
        const past: boolean = curAt >= 0 ? i < curAt : s.end < today;
        const cls: string = `rd-rm-goal${now ? " rd-rm-goal--current" : past ? " rd-rm-goal--past" : ""}${b.empty ? " rd-rm-goal--empty" : ""}`;
        return (
            <div tabIndex={0} class={cls} data-sprint={s.id} style={{ gridColumn: String(i + 1), gridRow: 2 }} {...handlers(`s:${s.id}`)}>
                <span class="rd-rm-goal__name">
                    {now ? `${s.name} · now` : s.name}
                    {objs.length > 0 && <span class="rd-rm-goal__count">{objs.length}</span>}
                </span>
                {b.empty ? (
                    <p class="rd-rm-goal__none">No objectives set</p>
                ) : (
                    <>
                        {b.goal !== "" && <p class="rd-rm-goal__text">{b.goal}</p>}
                        {b.shown.length > 0 && (
                            <ol class="rd-rm-objs">
                                {b.shown.map((o) => (
                                    <li class="rd-rm-obj">
                                        <span class="rd-rm-obj__text">{o.text}</span>
                                    </li>
                                ))}
                            </ol>
                        )}
                        {b.more > 0 && <span class="rd-rm-goal__more">{`${b.more} more`}</span>}
                    </>
                )}
            </div>
        );
    };
    const index: Map<string, number> = new Map(lay.range.map((s, i) => [s.id, i]));
    return (
        <>
            <div class="rd-bands__tools">
                <div class="rd-rm-tools__push">
                    <label class="rd-switch">
                        <input type="checkbox" role="switch" class="rd-switch__input" checked={showDelivered} onChange={(e) => onShowDelivered((e.currentTarget as HTMLInputElement).checked)} />
                        Show delivered milestones
                    </label>
                    <button type="button" class="rd-btn rd-btn--sm" onClick={toToday}>
                        Today
                    </button>
                </div>
            </div>
            <div class="rd-rm-wrap" ref={box}>
                <div class="rd-tl rd-rm-tl" style={{ "--rd-tl-cols": String(columns) }} onScroll={() => setOpen(null)}>
                    <div class="rd-tl__grid">
                        <div class="rd-tl__row rd-tl__head rd-rm-months" aria-hidden="true">
                            <div class="rd-tl__label" />
                            <div class="rd-tl__track">
                                {monthMarks(lay.range).map((m) => (
                                    <span class="rd-rm-month rd-text-axis" style={{ left: pct(m.at) }}>
                                        {m.month}
                                        {m.year !== "" && <small>{m.year}</small>}
                                    </span>
                                ))}
                            </div>
                        </div>
                        <div class="rd-tl__row rd-tl__head">
                            <div class="rd-tl__label" />
                            <div class="rd-tl__track rd-rm-ticks">
                                <div class="rd-tl__axis">
                                    {lay.range.map((s) => (
                                        <div class={`rd-tl__tick${current?.id === s.id ? " rd-tl__tick--current" : ""}`} data-sprint={s.id}>
                                            <span class="rd-rm-tick__name">{s.name}</span>
                                            <span class="rd-rm-tick__dates">{`${fmt(s.start)} – ${fmt(s.end)}`}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                        <div class="rd-tl__row rd-rm-lanes">
                            <div class="rd-rm-lanes__labels">
                                <div class="rd-tl__label">
                                    <span class="rd-rm-lane-name rd-text-axis">Milestones</span>
                                    <span class="rd-rm-lane-hint">Objective and due date</span>
                                </div>
                                <div class="rd-tl__label">
                                    <span class="rd-rm-lane-name rd-text-axis">Sprints</span>
                                    <span class="rd-rm-lane-hint">Sprint goal and ranked objectives</span>
                                </div>
                            </div>
                            {/* One track holds both lanes, so Tab visits each milestone before its sprints (G25). */}
                            <div class="rd-tl__track rd-rm-lanes__track">
                                {curAt >= 0 && <div class="rd-rm-cur" style={{ left: pct(curAt), width: pct(1) }} aria-hidden="true" />}
                                <div class="rd-rm-lanes__sep" aria-hidden="true" />
                                <div class="rd-tl__today" ref={line} data-today={today} style={{ left: pct(at) }} aria-hidden="true" />
                                {lay.blocks.map(dueFlag)}
                                {lay.noMilestone.map((run) => (
                                    <div class="rd-rm-ms rd-rm-ms--none" style={{ gridColumn: `${run.first + 1} / ${run.last + 2}`, gridRow: 1 }}>
                                        <div class="rd-rm-ms__top">
                                            <span class="rd-rm-ms__name">No milestone</span>
                                        </div>
                                    </div>
                                ))}
                                {focusOrder(lay).map((f) => (f.kind === "milestone" ? milestoneBlock(blockOf.get(f.first!)!) : sprintBlockEl(index.get(f.id)!)))}
                            </div>
                        </div>
                    </div>
                </div>
                {open && (
                    <div
                        class="rd-rm-card"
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
                        <CardBody open={open.key} lay={lay} place={place} status={status} goals={goals} objectives={objectives} copy={copy} current={current} fmt={fmt} linked={repoPage(repo?.url, "milestones") !== null} />
                    </div>
                )}
            </div>
            {lay.offAxis.length > 0 && (
                <section class="rd-rm-unsched" aria-label="Milestones with no sprint in view">
                    <MilestoneIcon />
                    <strong>Out of view</strong>
                    <span>No sprint in view:</span>
                    {lay.offAxis.map(({ milestone, due }) => {
                        const st: Status | undefined = status.get(milestone.id);
                        return (
                            <span class={`rd-rm-chip${st?.kind === "overdue" ? " rd-rm-chip--late" : ""}`} data-milestone={milestone.number}>
                                <MilestoneIcon />
                                {`${milestone.title} · ${st ? `${statusText(st, fmt)} · ` : ""}Due ${fmt(due)}`}
                            </span>
                        );
                    })}
                </section>
            )}
        </>
    );
}

function Legend(): VNode {
    return (
        <div class="rd-rm-legend" aria-hidden="true">
            <span>
                <span class="rd-rm-sw rd-rm-sw--elapsed" />
                Time elapsed
            </span>
            <span>
                <span class="rd-rm-sw rd-rm-sw--done" />
                Delivered
            </span>
            <span>
                <span class="rd-rm-sw rd-rm-sw--over" />
                Overdue
            </span>
            <span>
                <span class="rd-rm-sw rd-rm-sw--none" />
                No milestone
            </span>
            <span>
                <span class="rd-rm-sw rd-rm-sw--flag" />
                Due date
            </span>
            <span>
                <span class="rd-rm-sw rd-rm-sw--today" />
                Today
            </span>
        </div>
    );
}

// The line under the title: today, how long the current sprint runs, and the next due milestone.
function Summary({ today, current, place, fmt }: { today: string; current: Current; place: Placement; fmt: Fmt }): VNode {
    const next = place.dated.find((d) => d.closed === null && d.due >= today);
    let ends: string = "";
    if (current) {
        const left: number = dayNumber(current.end) - dayNumber(today);
        ends = left <= 0 ? "ends today" : left === 1 ? "ends tomorrow" : `ends in ${left} days`;
    }
    return (
        <p class="rd-rm__sub">
            Today is <strong>{fmt(today)}</strong>.
            {current && (
                <>
                    {" "}
                    <strong>{current.name}</strong> {ends}.
                </>
            )}
            {next && (
                <>
                    {" "}
                    Next due: <strong>{next.milestone.title}</strong>, {fmt(next.due)}.
                </>
            )}
        </p>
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
    const fmt: Fmt = shortDate(today);
    let body: VNode | null = null;
    let summary: VNode | null = null;
    if (load?.ok) {
        const current = currentSprint(load.sprints, today);
        const lay: Layout = layout(load.sprints, load.milestones, today, current, showDelivered, load.placements);
        const place: Placement = placement(load.sprints, load.milestones, load.placements, true);
        // A closed milestone never keeps the empty state away (D7, G20).
        const empty: boolean = lay.range.length === 0 || !place.dated.some((d) => d.closed === null);
        summary = empty ? null : <Summary today={today} current={current} place={place} fmt={fmt} />;
        body = (
            <>
                {empty ? (
                    <div class="rd-goal rd-goal--empty rd-rm-empty">
                        <div class="rd-goal__eyebrow">No objective on the roadmap</div>
                        {lay.range.length === 0 ? (
                            <>
                                <p class="rd-goal__text">The repository has no sprints yet.</p>
                                <p>The roadmap places objectives on the sprint axis. Create a sprint in Grooming, and a milestone with a due date and a description of its objective.</p>
                            </>
                        ) : (
                            <>
                                <p class="rd-goal__text">No open milestone has a due date yet.</p>
                                <p>The roadmap places milestones by their due dates. Create a milestone with a due date and a description of its objective in Grooming. Sprint objectives show here once a milestone is placed.</p>
                            </>
                        )}
                        <button type="button" class="rd-btn rd-btn--primary" onClick={onOpenGrooming}>
                            Open Grooming
                        </button>
                    </div>
                ) : narrow ? (
                    <NarrowView load={load} today={today} current={current} copy={copy} fmt={fmt} />
                ) : (
                    <Axis showDelivered={showDelivered} onShowDelivered={setShowDelivered} lay={lay} place={place} today={today} current={current} goals={load.goals} objectives={load.objectives} copy={copy} fmt={fmt} />
                )}
                {/* The narrow list holds its own undated group; beside the empty state it shows here (G19). */}
                {(!narrow || empty) && lay.undated.length > 0 && <Unscheduled undated={lay.undated} />}
                {!narrow && !empty && <Legend />}
            </>
        );
    }
    return (
        <section class="rd-page rd-timeline" aria-labelledby="rd-timeline-title">
            <header class="rd-groom__header">
                <div>
                    <Eyebrow name="Roadmap" />
                    <h1 class="rd-text-view-title" id="rd-timeline-title">
                        Timeline
                    </h1>
                    {summary}
                </div>
            </header>
            <LoadStatus state={state} onRetry={() => setAttempt(attempt + 1)} />
            {body}
        </section>
    );
}
