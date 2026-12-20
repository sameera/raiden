// The band view (story #88): each sprint is a horizontal band with the goal column on the left and
// the backlog column on the right, under the milestone that contains it (D8, D9, D15). The goal
// column holds the milestone headers and each band's sprint card (D17). Bands show only after the
// Grooming sync and the backlog load both succeeded (D5).
import { Fragment, type ComponentChildren, type VNode } from "preact";
import { createPortal } from "preact/compat";
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { ChoiceContext, Eyebrow } from "./eyebrow.tsx";
import { ExternalLink, repoPage } from "./links.tsx";
import { useRepo, type Repo } from "./repo.tsx";
import { LoadStatus, MESSAGES, useBacklogLoad, type BacklogSync, type LiveSource, type LoadCause, type LoadState } from "./livebacklog.tsx";
import { applyEdits, dropFinished, finishedFor, movedBands, recordEdit, seedFinished, storeFinished, syncToSave, writtenSprints, type Edit, type EditInput, type Finished } from "./groomingcache.ts";
import { dueDate, placement, type Choices } from "./timelinelogic.ts";
import { CARRY_COLLAPSED, carryCount, carryGroups, carryingSprints, dropAllowed, readCarryCollapsed, type CarryGroup } from "./carryover.ts";
import { SWITCH_CAUSE_TEXT, switchToRaiden, warningKind, type SwitchCause } from "./raidenproject.ts";
import { readChoice } from "./projectchoice.ts";
import { syncGrooming, type Milestone, type Objective, type Sprint, type SyncLoad } from "./groomingsync.ts";
import { DEFAULT_BACKLOG_WIDTH, Divider, fit, limits } from "./grooming.tsx";
import { columnMax, fitIssueWidth, isColumn, useIssueLayout, type IssueSprintData } from "./issuesheet.tsx";
import { assignBands, bandIds, bandItems, BandRows, shownBands } from "./bandrows.tsx";
import { bandsShowing, foundBand, FoundRow, loadedMatch, LookupMessage, numberQuery, useFoundIssue, type Lookup } from "./foundissue.tsx";
import { blockOf, gapAt, headerBlock, placeAtGap, type GapPlacement } from "./backloglist.ts";
import { MOVE_MARKER, onlyMarker, useMoves } from "./moves.ts";
import { SPRINT_MARKER, useSprintPlaces, type SprintPlaces } from "./sprintplace.ts";
import { useOrderSaves, type OrderSaves } from "./bandorder.ts";
import { currentSprint, loadProgress, localToday, type Progress } from "./progress.ts";
import { buildTree, filterTree, type BacklogCause, type BacklogLoad, type LiveIssue, type TreeNode } from "./backlogload.ts";
import { loadSprintValues } from "./sprintvalues.ts";
import { anchorOf, parentMap, placeBlock, subtreeOf } from "./subtree.ts";
import { loadShown, loadStarted, logTiming, now, span } from "./timing.ts";
import { sameSource, useRememberedSync, writeRememberedSync, type BacklogHint } from "./syncmemory.ts";
import { readSaved, removeSaved, writeSaved } from "./savedcopy.ts";
import { editsOpen, WAITING_NOTE } from "./editgate.ts";
import { SprintGoalAndObjectives } from "./sprintnotes.tsx";

const NO_OBJECTIVES: Objective[] = [];
const NO_CHOICES: Choices = new Map();
// The key of the "No milestone" place among the milestone ids a sprint drag can be over.
const NO_PLACE: string = "\u0000no-milestone";
import { SprintForm } from "./sprintform.tsx";
import { saveSprint, type SprintInput } from "./sprints.ts";
import { MilestoneForm } from "./milestoneform.tsx";
import { createMilestone, type MilestoneInput } from "./milestones.ts";
import { useEdgeScroll } from "./edgescroll.ts";
import { ExternalIcon, MilestoneIcon, PlusIcon } from "./icons.tsx";

// Where a sheet drag would drop: the band, the shown row the marker sits before, or the shown row it
// sits after when it is below the last one. Both null is the top of a band with no shown rows.
interface Insertion {
    band: string;
    before: string | null;
    after: string | null;
    // The band's shown rows in page order, the rows the gaps sit between (epic #159, G13).
    shown: string[];
}

export type BandEntry =
    | { kind: "milestone"; milestone: Milestone; sprints: Sprint[]; start: string | null }
    | { kind: "sprint"; sprint: Sprint; milestone: Milestone | null };

export { dueDate } from "./timelinelogic.ts";

// The view top to bottom. Sprints go in date order. Each sprint sits under its placing milestone:
// the lead's saved choice first, then the one with the earliest due date on or after the sprint's
// start (the rule shared with the Timeline, in timelinelogic.ts). A sprint under no milestone has
// no header. A milestone with no due date takes no sprints; its header follows the last sprint band
// (D9, G28, G30; epic #311, D3).
export function placeSprints(sprints: Sprint[], milestones: Milestone[], choices: Choices): BandEntry[] {
    const { dated, under, loose } = placement(sprints, milestones, choices);
    const out: BandEntry[] = [];
    for (const { milestone: m } of dated) {
        const own: Sprint[] = under.get(m.id)!;
        out.push({ kind: "milestone", milestone: m, sprints: own, start: own[0]?.start ?? null });
        own.forEach((s) => out.push({ kind: "sprint", sprint: s, milestone: m }));
    }
    loose.forEach((s) => out.push({ kind: "sprint", sprint: s, milestone: null }));
    milestones
        .filter((m) => m.state !== "CLOSED" && dueDate(m) === null)
        .sort((a, b) => a.number - b.number)
        .forEach((m) => out.push({ kind: "milestone", milestone: m, sprints: [], start: null }));
    return out;
}

export interface BandFilters {
    // A completed sprint ended before today.
    hideCompleted: boolean;
    // An empty sprint holds no rows, whatever the text filter shows.
    hideEmpty: boolean;
}

export const DEFAULT_BAND_FILTERS: BandFilters = { hideCompleted: true, hideEmpty: true };

// A stored value as band filters. A missing or malformed field takes its default.
export function readBandFilters(value: unknown): BandFilters {
    const v: Record<string, unknown> = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
    return {
        hideCompleted: typeof v.hideCompleted === "boolean" ? v.hideCompleted : DEFAULT_BAND_FILTERS.hideCompleted,
        hideEmpty: typeof v.hideEmpty === "boolean" ? v.hideEmpty : DEFAULT_BAND_FILTERS.hideEmpty,
    };
}

// The entries left after the band filters. A milestone header whose sprints are all hidden goes
// too; a header that never held sprints stays. `occupied` holds the ids of sprints with rows. An
// empty sprint hides only once it has ended, so the current sprint and every later one stay drop
// targets (story #138, D8, G16).
// `carrying` holds the ended sprints that hold issues: the carry-over band shows them, so their own
// bands go whatever the filters say (epic #324, D1).
// `held` is the sprint of a found issue: its band shows whatever the hide switches say (epic #312, D3).
export function filterEntries(
    entries: BandEntry[],
    filters: BandFilters,
    today: string,
    occupied: Set<string>,
    current: string | null,
    carrying: Set<string> = new Set(),
    held: string | null = null,
): BandEntry[] {
    const empty = (s: Sprint): boolean => !occupied.has(s.id) && s.id !== current && s.end < today;
    const shows = (s: Sprint): boolean => !carrying.has(s.id) && (s.id === held || (!(filters.hideCompleted && s.end < today) && !(filters.hideEmpty && empty(s))));
    return entries.filter((e: BandEntry) => (e.kind === "sprint" ? shows(e.sprint) : e.sprints.length === 0 || e.sprints.some(shows)));
}

export function formatDate(date: string): string {
    return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

const EMPTY_SPRINT: SprintInput = { name: "", start: "", end: "" };
const DAY_MS: number = 24 * 60 * 60 * 1000;

function shiftDay(date: string, days: number): string {
    return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

// The dates a new sprint starts with: the day after the latest sprint ends, for as many days as
// that sprint lasts. With no sprint the form starts empty.
export function nextSprintDates(sprints: Sprint[]): SprintInput {
    const last: Sprint | undefined = sprints.reduce<Sprint | undefined>((a: Sprint | undefined, s: Sprint) => (a === undefined || s.end > a.end ? s : a), undefined);
    if (last === undefined) {
        return EMPTY_SPRINT;
    }
    const days: number = Math.round((Date.parse(`${last.end}T00:00:00Z`) - Date.parse(`${last.start}T00:00:00Z`)) / DAY_MS);
    const start: string = shiftDay(last.end, 1);
    return { name: "", start, end: shiftDay(start, days) };
}

// A milestone header: title, start, due date, the description as read-only text, and a link that
// opens the milestone for editing in GitHub in a new tab (G29).
function MilestoneHeader({ entry, repo, sprintDrop }: { entry: BandEntry & { kind: "milestone" }; repo: Repo | null; sprintDrop?: SprintDrop }): VNode {
    const m: Milestone = entry.milestone;
    const due: string | null = dueDate(m);
    const href: string | null = repoPage(repo?.url, `milestones/${m.number}/edit`);
    return (
        <div class={`rd-milestone${sprintDrop?.over ? " is-sprint-over" : ""}`} data-title={m.title} data-due={due ?? ""} data-start={entry.start ?? ""} data-milestone={m.id} {...sprintHandlers(sprintDrop)}>
            <div class="rd-milestone__line">
                <span class="rd-milestone__title rd-text-axis">{m.title}</span>
                {entry.start !== null && <span class="rd-milestone__start rd-text-small">{`Starts ${formatDate(entry.start)}`}</span>}
                {due !== null && <span class="rd-milestone__due rd-text-small">{`Due ${formatDate(due)}`}</span>}
                {href !== null && (
                    <ExternalLink class="rd-milestone__edit rd-text-small" href={href}>
                        Edit in GitHub
                    </ExternalLink>
                )}
            </div>
            {m.description !== "" && <p class="rd-milestone__desc rd-text-small">{m.description}</p>}
        </div>
    );
}

// The current sprint's progress read. It runs after the sync and never holds back the bands: the
// card shows the read running, its bar, or its failure with a Try again of its own.
export type SprintProgress =
    | { status: "none" }
    | { status: "loading" }
    | { status: "ready"; progress: Progress }
    | { status: "failed"; cause: BacklogCause; retry: () => void };

interface CardProps {
    name: string;
    detail: string;
    // Set for the current sprint only: its band carries the glow and its card carries the bar (G31, G32).
    progress?: SprintProgress | null;
    // The sprint's goal; the side sheet has none (D8, G9).
    goal?: VNode | null;
    // Opens the sprint form for this sprint: set only on a Raiden sprint's card for an editor
    // (story #123, D5).
    onEdit?: () => void;
    // The open sprint form, shown in place of the name and dates while the lead edits them.
    form?: VNode | null;
    // Set for an editor: the drag handle that starts a sprint drag (epic #311, D5).
    onDragSprint?: (on: boolean, dt?: DataTransfer | null) => void;
}

function ProgressBar({ progress }: { progress: Progress }): VNode {
    const share: number = progress.total === 0 ? 0 : Math.round((progress.closed / progress.total) * 100);
    return (
        <div class="rd-band__progress">
            <div class="rd-progress" role="img" aria-label={`${progress.closed} of ${progress.total} issues closed, ${share}%`}>
                <div class="rd-progress__seg rd-progress__seg--done" style={{ width: `${share}%` }} />
            </div>
            <div class="rd-progress__legend">
                <span>
                    <b>{`${progress.closed} of ${progress.total} closed`}</b>
                    {` · ${share}%`}
                </span>
            </div>
        </div>
    );
}

// A sprint card in the goal column: the sprint's name and dates, its goal, and the progress bar of
// the current sprint (D17, story #103).
const PROGRESS_FAILED: Record<BacklogCause, string> = {
    "signed-out": "Sign in to GitHub to see it.",
    "cannot-read": "You cannot read the GitHub project that supplies this sprint.",
    "rate-limit": "GitHub's rate limit was reached. Wait a few minutes.",
    other: "Something went wrong reading it.",
};

function ProgressState({ progress }: { progress: Exclude<SprintProgress, { status: "none" }> }): VNode {
    if (progress.status === "ready") {
        return <ProgressBar progress={progress.progress} />;
    }
    if (progress.status === "loading") {
        return (
            <p class="rd-band__progress rd-band__progress-state rd-text-small" role="status">
                Reading progress from GitHub…
            </p>
        );
    }
    // A failed or incomplete read shows no bar, only why (D10).
    return (
        <div class="rd-band__progress rd-band__progress-failed">
            <p class="rd-band__progress-state rd-text-small" role="alert">
                {`Progress could not load. ${PROGRESS_FAILED[progress.cause]}`}
            </p>
            <button type="button" class="rd-btn rd-btn--sm" onClick={progress.retry}>
                Try again
            </button>
        </div>
    );
}

function SprintCard({ name, detail, progress, goal, onEdit, form, onDragSprint }: CardProps): VNode {
    return (
        <div class="rd-band__card">
            {form ?? (
                <div class="rd-band__label">
                    {onDragSprint && (
                        <span
                            class="rd-band__handle"
                            draggable={true}
                            role="img"
                            aria-label={`Drag sprint ${name} to a milestone`}
                            title="Drag to a milestone"
                            onDragStart={(e: DragEvent) => {
                                onDragSprint(true, e.dataTransfer);
                            }}
                            onDragEnd={() => onDragSprint(false)}
                        >
                            <svg width="12" height="16" viewBox="0 0 12 16" fill="currentColor" aria-hidden="true">
                                <circle cx="3" cy="3" r="1.4" />
                                <circle cx="9" cy="3" r="1.4" />
                                <circle cx="3" cy="8" r="1.4" />
                                <circle cx="9" cy="8" r="1.4" />
                                <circle cx="3" cy="13" r="1.4" />
                                <circle cx="9" cy="13" r="1.4" />
                            </svg>
                        </span>
                    )}
                    <b class="rd-band__name">{name}</b>
                    <span class="rd-band__dates rd-text-small">{detail}</span>
                    {onEdit && (
                        <button type="button" class="rd-btn rd-btn--ghost rd-btn--sm rd-band__edit" aria-label={`Edit sprint ${name}`} onClick={onEdit}>
                            Edit
                        </button>
                    )}
                </div>
            )}
            {goal}
            {progress && progress.status !== "none" && <ProgressState progress={progress} />}
        </div>
    );
}

// What a drag carries: the dragged issue, and for a header drag the shown rows of its group.
interface DragBlock {
    id: string;
    header: boolean;
    group: string[];
}

// A band's drop target, for an editor (story #114, D8): whether a drag may drop here, and the
// row identity a drop delivers.
interface BandDrop {
    accepts: (dt: DataTransfer | null) => boolean;
    // Hears where an accepted drag is over the target, and the drop's own event before onDrop.
    onPoint?: (e: DragEvent) => void;
    onDrop: (id: string) => void;
    over: boolean;
    onOver: (over: boolean) => void;
}

interface BandProps extends CardProps {
    // The band's key: the sprint's id.
    band: { sprint: string };
    label: string;
    children?: ComponentChildren;
    drop?: BandDrop;
    // Takes a dropped sprint when the band sits under a milestone (epic #311, D6).
    sprintDrop?: SprintDrop;
}

// A milestone group's drop target for a sprint drag: its header and every sprint band under it
// take the drop, and the whole group is highlighted as one target (D6).
interface SprintDrop {
    accepts: (dt: DataTransfer | null) => boolean;
    onDrop: (sprint: string) => void;
    over: boolean;
    onOver: (over: boolean) => void;
}

// Whether a drag carries only a sprint's marker: no text, files, link or row marker (G16, G17).
function onlySprintMarker(dt: DataTransfer | null | undefined): boolean {
    const types: string[] = Array.from((dt?.types ?? []) as ArrayLike<string>);
    return types.length === 1 && types[0] === SPRINT_MARKER;
}

function sprintHandlers(drop: SprintDrop | undefined): Record<string, ((e: DragEvent) => void) | undefined> {
    if (!drop) {
        return {};
    }
    const allow = (e: DragEvent): boolean => {
        if (!drop.accepts(e.dataTransfer)) {
            return false;
        }
        e.preventDefault();
        if (e.dataTransfer) {
            e.dataTransfer.dropEffect = "move";
        }
        return true;
    };
    return {
        onDragEnter: (e: DragEvent) => {
            if (allow(e)) {
                drop.onOver(true);
            }
        },
        onDragOver: (e: DragEvent) => {
            if (allow(e) && !drop.over) {
                drop.onOver(true);
            }
        },
        onDragLeave: (e: DragEvent) => {
            const to = e.relatedTarget as Node | null;
            if (!to || !(e.currentTarget as HTMLElement).contains(to)) {
                drop.onOver(false);
            }
        },
        onDrop: (e: DragEvent) => {
            drop.onOver(false);
            if (allow(e)) {
                drop.onDrop(e.dataTransfer?.getData(SPRINT_MARKER) ?? "");
            }
        },
    };
}

// The drag handlers of a drop target: a band, or the side sheet. A drop is taken only when `drop`
// accepts the drag (D8, G6).
function dropHandlers(drop: BandDrop | undefined): Record<string, ((e: DragEvent) => void) | undefined> {
    if (!drop) {
        return {};
    }
    const allow = (e: DragEvent): boolean => {
        if (!drop.accepts(e.dataTransfer)) {
            return false;
        }
        e.preventDefault();
        if (e.dataTransfer) {
            e.dataTransfer.dropEffect = "move";
        }
        return true;
    };
    return {
        onDragEnter: (e: DragEvent) => {
            if (allow(e)) {
                drop.onOver(true);
                drop.onPoint?.(e);
            }
        },
        onDragOver: (e: DragEvent) => {
            if (allow(e)) {
                if (!drop.over) {
                    drop.onOver(true);
                }
                drop.onPoint?.(e);
            }
        },
        onDragLeave: (e: DragEvent) => {
            const to = e.relatedTarget as Node | null;
            if (!to || !(e.currentTarget as HTMLElement).contains(to)) {
                drop.onOver(false);
            }
        },
        onDrop: (e: DragEvent) => {
            drop.onOver(false);
            if (allow(e)) {
                drop.onPoint?.(e);
                drop.onDrop(e.dataTransfer?.getData(MOVE_MARKER) ?? "");
            }
        },
    };
}

// One band: the card first, then the rows, in this order at every width (D11, G43). Its card and
// rows take a dropped row; a milestone header and the "No milestone" break never do (G5).
function Band({ band, label, children, drop, sprintDrop, ...card }: BandProps): VNode {
    const rows = dropHandlers(drop);
    const sprints = sprintHandlers(sprintDrop);
    // A sprint drag goes to the group's handlers and an issue drag to the band's own (G16).
    const handlers: Record<string, ((e: DragEvent) => void) | undefined> = {};
    for (const name of ["onDragEnter", "onDragOver", "onDragLeave", "onDrop"]) {
        handlers[name] = (e: DragEvent) => (sprintDrop?.accepts(e.dataTransfer) || (sprintDrop && onlySprintMarker(e.dataTransfer)) ? sprints[name]?.(e) : rows[name]?.(e));
    }
    return (
        <div class={`rd-band${card.progress ? " is-current" : ""}${drop?.over ? " is-over" : ""}${sprintDrop?.over ? " is-sprint-over" : ""}`} data-sprint={band.sprint} role="group" aria-label={label} {...handlers}>
            <SprintCard {...card} />
            <div class="rd-band__rows">{children}</div>
        </div>
    );
}

interface SideSheetProps {
    // The rows of the issues with no sprint.
    children: ComponentChildren;
    drop?: BandDrop;
    // Below 760 pixels the sheet sits below the backlog.
    drawer: boolean;
    // A link at the end of the header, such as New initiative.
    action?: VNode | null;
}

// What the side sheet says when it shows no row (G4, G5). `total` counts the issues with no
// sprint, whatever the text filter shows.
function SheetEmpty({ total }: { total: number }): VNode {
    return <p class="rd-sheet__empty rd-text-small">{total === 0 ? "There are no unplanned issues." : "No unplanned issue matches the filter."}</p>;
}

// The side sheet (story #137, D1, D2): the issues with no sprint, in the band row list, right of
// the bands. It has no sprint goal (G9). For an editor it is a drop target that clears a sprint.
// Its pane scrolls on its own and stays in view: sticky below the host's header in the panel, fixed
// to the window's bottom in the drawer. The switch only changes classes, so the pane, its rows and
// its scroll position stay (D4, G20, G34).
function SideSheet({ children, drop, drawer, action }: SideSheetProps): VNode {
    return (
        <aside
            class={`rd-sheet${drawer ? " rd-sheet--drawer" : ""}${drop?.over ? " is-over" : ""}`}
            data-band="none"
            aria-label="Unplanned issues"
            {...dropHandlers(drop)}
        >
            <div class="rd-sheet__pane">
                <header class="rd-sheet__head">
                    <h2 class="rd-text-axis rd-sheet__title">Unplanned</h2>
                    <span class="rd-sheet__sub rd-text-small">Issues with no sprint</span>
                    {action}
                </header>
                <div class="rd-sheet__rows">{children}</div>
            </div>
        </aside>
    );
}

// Runs the Grooming sync for the current repository and person, and finds the current sprint. An
// answer kept for an earlier repository, person or attempt reads as loading (G20).
type SyncWithCurrent = (SyncLoad & { ok: false }) | (SyncLoad & { ok: true; current: Sprint | null });

async function syncAndCurrent(live: LiveSource, repo: Repo): Promise<SyncWithCurrent> {
    const syncing: () => number = span("sync");
    const sync: SyncLoad = await syncGrooming(live.gateway, repo);
    logTiming(sync.ok ? "sync" : "sync failed", { syncMs: syncing() });
    if (!sync.ok) {
        return sync;
    }
    return { ...sync, current: currentSprint(sync.sprints, localToday()) };
}

function useGroomingSync(live: LiveSource, repo: Repo | null, attempt: number): SyncWithCurrent | null {
    const key: string = JSON.stringify([live.login, repo?.owner, repo?.name, repo?.url, attempt]);
    const [state, setState] = useState<{ key: string; load: SyncWithCurrent } | null>(null);
    useEffect(() => {
        if (!repo) {
            return;
        }
        let current = true;
        loadStarted();
        void syncAndCurrent(live, repo).then((load: SyncWithCurrent) => {
            if (current) {
                setState({ key, load });
            }
        });
        return () => {
            current = false;
        };
    }, [live.gateway, key]);
    return state !== null && state.key === key ? state.load : null;
}

// The current sprint's progress, read once the sync has named the sprint. A sprint that is not from
// the sync source counts nothing. The answer is kept with the sync answer and retry it was read
// for, so a later load never shows an earlier sprint's bar (G20).
// On a Raiden Project the current sprint keeps its glow and shows no bar, and nothing is read
// (story #293, D7, G18). "Try again" is the one read that does not follow a fresh sync, so it
// repeats the choice read first and reads a project only when the server answers "not on a Raiden
// Project" (D4, G14).
function useSprintProgress(live: LiveSource, repo: Repo | null, sync: SyncWithCurrent | null, onSwitched: () => void): { sprint: string; progress: SprintProgress } | null {
    const [retries, setRetries] = useState<number>(0);
    const [state, setState] = useState<{ for: SyncWithCurrent; retries: number; progress: SprintProgress } | null>(null);
    const current: Sprint | null = sync?.ok ? sync.current : null;
    const counted: boolean = current !== null && sync?.ok === true && !sync.onRaiden && current.synced && sync.source !== null && current.field === sync.source.field;
    useEffect(() => {
        if (!repo || !sync?.ok || !current || !counted || !sync.source) {
            return;
        }
        let active = true;
        const reading: () => number = span("progress");
        const retry = (): void => setRetries((n: number) => n + 1);
        const read = async (): Promise<Awaited<ReturnType<typeof loadProgress>> | "switched"> => {
            if (retries > 0) {
                const choice: "on" | "off" | "failed" = await readChoice(live.gateway, repo);
                if (choice === "on") {
                    return "switched";
                }
                if (choice === "failed") {
                    return { ok: false, cause: "other" };
                }
            }
            return loadProgress(live.gateway, repo, sync.source!, current);
        };
        void read().then((result) => {
            if (!active) {
                return;
            }
            if (result === "switched") {
                onSwitched();
                return;
            }
            logTiming(result.ok ? "progress" : "progress failed", { progressMs: reading() });
            setState({ for: sync, retries, progress: result.ok ? { status: "ready", progress: result.progress } : { status: "failed", cause: result.cause, retry } });
        });
        return () => {
            active = false;
        };
    }, [sync, retries]);
    if (!current) {
        return null;
    }
    if (sync?.ok && sync.onRaiden) {
        return { sprint: current.id, progress: { status: "none" } };
    }
    if (!counted) {
        return { sprint: current.id, progress: { status: "ready", progress: { sprint: current.id, closed: 0, total: 0 } } };
    }
    if (state === null || state.for !== sync || state.retries !== retries) {
        return { sprint: current.id, progress: { status: "loading" } };
    }
    return { sprint: current.id, progress: state.progress };
}

// The backlog with each query issue's sprint value, read once the backlog and the sync have both
// answered and the sync names a source. With no source no issue has a sprint value, so the step
// is skipped and the backlog stands as read. The step is skipped too when the backlog already
// carries the values for this very source, read in the project pages. The answer is kept with the
// backlog and sync answers it was read for, so an answer for an earlier repository, person or
// attempt reads as loading.
function useSprintValues(live: LiveSource, backlog: BacklogLoad | null, sync: SyncWithCurrent | null): BacklogLoad | null {
    const [state, setState] = useState<{ backlog: BacklogLoad; sync: SyncWithCurrent; load: BacklogLoad } | null>(null);
    const inline: boolean = backlog?.ok === true && sync?.ok === true && sync.source !== null && sameSource(backlog.sprintSource, sync.source);
    useEffect(() => {
        if (!backlog?.ok || !sync?.ok || !sync.source || inline) {
            return;
        }
        let active = true;
        void loadSprintValues(live.gateway, backlog.issues, sync.source).then((read) => {
            if (active) {
                setState({ backlog, sync, load: read.ok ? { ok: true, issues: read.issues, hidden: backlog.hidden, unreadable: backlog.unreadable } : read });
            }
        });
        return () => {
            active = false;
        };
    }, [live.gateway, backlog, sync]);
    if (!backlog?.ok || !sync?.ok || !sync.source || inline) {
        return backlog;
    }
    return state !== null && state.backlog === backlog && state.sync === sync ? state.load : null;
}

// The reads of a Grooming load as one state. The backlog and the sync start together; the sprint
// values follow once both answered. Loading until all answered, then the first failure, else the
// backlog (D5, G18). The current sprint's progress follows on its own and never holds the bands back.
// When the last finished load of this person and repository is remembered, its bands show at once
// and the full load runs behind them (`refresh`). A failed refresh keeps those bands.
interface GroomingLoad {
    state: LoadState;
    sync: SyncWithCurrent | null;
    progress: { sprint: string; progress: SprintProgress } | null;
    // Set while the shown bands are the remembered ones: the refresh is running, or it failed.
    refresh: { status: "running" } | { status: "failed"; cause: LoadCause } | null;
    // True when this visit began with remembered bands, also after the refresh replaced them.
    cached: boolean;
    // True while the shown sync is a saved copy and the page does not yet know whether the
    // repository is on a Raiden Project: no banner, no GitHub comparison, no progress (D8, G23).
    choiceUnknown: boolean;
    // True while the shown sync is a saved copy. It holds no ownerUser, so the red banner waits for
    // the fresh sync rather than show without its button (story #292, D8, G23).
    fromSaved: boolean;
    // Each issue's band as the lead moved it, and its GitHub sprint after a confirmed GitHub write.
    moved: Map<string, string | null>;
    written: Map<string, string | null>;
    // Keeps a change the lead made on top of every answer and in the remembered load, so neither a
    // fresh answer read before the change nor a later visit undoes it.
    edit: (edit: EditInput) => void;
    // Puts a sprint the lead just saved into the loaded sprints, in place of the record with its
    // identity, so its band appears or moves without a new sync (story #122, D7).
    addSprint: (sprint: Sprint) => void;
    // Puts a created milestone among the loaded ones, so its header appears without a new sync
    // (story #216, D7).
    addMilestone: (milestone: Milestone) => void;
}

const NO_EDITS: Edit[] = [];
const isSprintEdit = (edit: Edit): boolean => edit.kind === "sprint" || edit.kind === "milestone" || edit.kind === "raiden";

function useGroomingLoad(live: LiveSource, repo: Repo | null, attempt: number): GroomingLoad {
    const loaded: SyncWithCurrent | null = useGroomingSync(live, repo, attempt);
    const [, setVersion] = useState<number>(0);
    // The remembered load of this person and repository, read once when either changes.
    const viewKey: string = JSON.stringify([live.login, repo?.owner, repo?.name, repo?.url]);
    const first = useRef<{ key: string; entry: Finished | null }>({ key: "", entry: null });
    if (first.current.key !== viewKey) {
        first.current = { key: viewKey, entry: repo ? (finishedFor(live.login, repo) ?? null) : null };
    }
    // A saved copy of an earlier visit is read once, while this visit's reads run. It is used only if
    // no load of this visit has stored its own answer first (epic #253, D1, D4).
    const saved = live.saved;
    useEffect(() => {
        if (!repo || !saved) {
            return;
        }
        let active = true;
        void readSaved(saved, live.login, repo, Date.now()).then((copy) => {
            if (!active || copy === null || first.current.key !== viewKey || first.current.entry !== null) {
                return;
            }
            const entry: Finished | undefined = seedFinished(live.login, repo, { sync: copy.sync, state: copy.state, progress: null, fromSaved: true });
            if (entry !== undefined) {
                first.current = { key: viewKey, entry };
                setVersion((v: number) => v + 1);
            }
        });
        return () => {
            active = false;
        };
    }, [viewKey, saved]);
    const cached: Finished | null = first.current.entry;
    // When the load that is running began: a change saved before it is in its answer.
    const loadKey: string = JSON.stringify([viewKey, attempt]);
    const began = useRef<{ key: string; at: number }>({ key: "", at: 0 });
    if (began.current.key !== loadKey) {
        began.current = { key: loadKey, at: now() };
    }
    // The changes made since the remembered or finished load was read, also by an earlier visit.
    const edits: Edit[] = (repo ? finishedFor(live.login, repo)?.edits : undefined) ?? NO_EDITS;
    // Writes the last finished load to the host's saved copy. A load that itself came from the copy is
    // not written back.
    const save = (): void => {
        const entry: Finished | undefined = repo ? finishedFor(live.login, repo) : undefined;
        if (repo && saved && entry !== undefined && !entry.fromSaved) {
            void writeSaved(saved, live.login, repo, { sync: syncToSave(entry), state: entry.state }, Date.now());
        }
    };
    const edit = (change: EditInput): void => {
        if (repo) {
            recordEdit(live.login, repo, { ...change, at: now() } as Edit);
            // With a linked GitHub project the copy changes only with fresh answers (epic #253, D10).
            const entry: Finished | undefined = finishedFor(live.login, repo);
            if (entry !== undefined && syncToSave(entry) !== entry.sync) {
                save();
            }
            setVersion((v: number) => v + 1);
        }
    };
    const addSprint = (sprint: Sprint): void => edit({ kind: "sprint", sprint });
    const addMilestone = (milestone: Milestone): void => edit({ kind: "milestone", milestone });
    const sync: SyncWithCurrent | null = useMemo(() => (loaded?.ok ? applyEdits(loaded, edits) : loaded), [loaded, edits]);
    // Progress reads again when the sprints change, but not for a move, an order or a goal.
    const sprintEdits: number = edits.filter(isSprintEdit).length;
    const forProgress: SyncWithCurrent | null = useMemo(
        () => (loaded?.ok ? applyEdits(loaded, edits.filter(isSprintEdit)) : loaded),
        [loaded, sprintEdits],
    );
    const backlogSync: BacklogSync = loaded === null ? null : loaded.ok ? { ok: true, backlogProject: loaded.backlogProject, source: loaded.source } : { ok: false };
    const hint: BacklogHint | null = useRememberedSync(live, repo, attempt);
    const backlog = useBacklogLoad(live, repo, attempt, useMemo(() => backlogSync, [loaded]), hint);
    // Remember what a good sync named, so the next load can start the backlog read at once.
    useEffect(() => {
        if (repo && loaded?.ok) {
            writeRememberedSync(live.prefs, live.login, repo, { backlogProject: loaded.backlogProject, source: loaded.source });
        }
    }, [loaded]);
    const valued: BacklogLoad | null = useSprintValues(live, backlog, loaded);
    // Starts as soon as the sync answers, while the backlog may still be loading.
    const progress = useSprintProgress(live, repo, forProgress, () => edit({ kind: "raiden" }));
    const moved: Map<string, string | null> = useMemo(() => movedBands(edits), [edits]);
    const written: Map<string, string | null> = useMemo(() => writtenSprints(edits), [edits]);
    // A saved copy holds no choice (G23): it is taken from the shell's page-memory read. A switch made on this
    // page is known too, from its edit.
    const choice = useContext(ChoiceContext);
    const choiceOn: boolean | null = choice?.status === "on" ? true : choice?.status === "off" ? false : null;
    const switched: boolean = edits.some((edit: Edit) => edit.kind === "raiden");
    const choiceUnknown: boolean = cached?.fromSaved === true && choiceOn === null && !switched;
    const shownCache: SyncWithCurrent | null = useMemo(() => {
        if (!cached) {
            return null;
        }
        const sync: SyncWithCurrent = cached.fromSaved && choiceOn === true && !switched ? applyEdits(cached.sync, [{ kind: "raiden", at: 0 }, ...edits]) : applyEdits(cached.sync, edits);
        return sync;
    }, [cached, edits, choiceOn]);
    // Remember this load once it finished, for the next visit.
    const readyProgress: { sprint: string; progress: SprintProgress } | null = progress?.progress.status === "ready" ? progress : null;
    useEffect(() => {
        if (repo && loaded?.ok && valued?.ok) {
            const dropped: boolean = storeFinished(live.login, repo, { sync: loaded, state: valued, progress: readyProgress }, began.current.at);
            if (dropped) {
                setVersion((v: number) => v + 1);
            }
        }
    }, [valued, loaded, readyProgress?.sprint]);
    // Save the complete fresh set once, and never the progress value (D4, G3, G6). It runs after the
    // effect above, so the finished load is this one.
    const savedSet = useRef<unknown>(null);
    useEffect(() => {
        if (repo && saved && loaded?.ok && valued?.ok && savedSet.current !== valued) {
            savedSet.current = valued;
            save();
        }
    }, [valued, loaded]);
    const shown = { moved, written, edit, addSprint, addMilestone };
    // The backlog waits for the sync (epic #206, D2), so a failed sync is shown as it is.
    let fresh: LoadState = null;
    if (sync !== null && !sync.ok) {
        fresh = { ok: false, cause: sync.cause };
    } else if (sync !== null && backlog !== null) {
        fresh = !backlog.ok ? backlog : valued;
    }
    // GitHub refusing access, or a sign-out, removes this repository's saved copy (D6, G13).
    const refused: boolean = fresh !== null && !fresh.ok && (fresh.cause === "cannot-read" || fresh.cause === "cannot-read-project" || fresh.cause === "signed-out");
    useEffect(() => {
        if (refused && repo) {
            dropFinished(live.login, repo);
            first.current = { key: viewKey, entry: null };
            if (saved) {
                void removeSaved(saved, live.login, repo);
            }
        }
    }, [refused, viewKey]);
    if (fresh?.ok && sync?.ok) {
        return { state: fresh, sync, progress, refresh: null, cached: cached !== null, choiceUnknown: false, fromSaved: false, ...shown };
    }
    // A refused access or a sign-out drops the last-seen lists; only a passing cause keeps them (D6, G13).
    if (cached !== null && shownCache !== null && !refused) {
        const refresh: GroomingLoad["refresh"] = fresh === null ? { status: "running" } : { status: "failed", cause: (fresh as { ok: false; cause: LoadCause }).cause };
        const none: { sprint: string; progress: SprintProgress } | null = choiceUnknown && shownCache.current ? { sprint: shownCache.current.id, progress: { status: "none" } } : null;
        const progress: GroomingLoad["progress"] = none ?? (shownCache.onRaiden && cached.progress ? { sprint: cached.progress.sprint, progress: { status: "none" } } : cached.progress);
        return { state: cached.state, sync: shownCache, progress, refresh, cached: true, choiceUnknown, fromSaved: cached.fromSaved === true, ...shown };
    }
    return { state: fresh, sync: null, progress: null, refresh: null, cached: false, choiceUnknown: false, fromSaved: false, ...shown };
}

interface BandPageProps {
    alertSlot?: HTMLElement | null;
    live: LiveSource;
    // The lead's preferred backlog width. Unset, the backlog takes its default share (D18).
    backlogWidth?: number;
    onBacklogWidth?: (value: number, final: boolean) => void;
    sheetWidth?: number;
    onSheetWidth?: (value: number, final: boolean) => void;
    // The band filters the page opens with, and where a change goes to be remembered.
    bandFilters?: BandFilters;
    onBandFilters?: (value: BandFilters) => void;
}

// Below this window width the two columns stack (D11). From it up, they also stack when the width
// beside the side sheet is under it (D3, G18).
export const STACK_BELOW: number = 760;
// The goal column's default share of the view. The backlog takes the rest, less the divider.
export const GOAL_SHARE: number = 0.25;
const DIVIDER_W: number = 16;
const DEFAULT_SHEET_WIDTH: number = 320;
const MIN_SHEET_WIDTH: number = 240;
const MIN_BAND_AREA: number = 360;
const FALLBACK_SHEET_MAX: number = 720;

// Whether the bands stack: below the window breakpoint, or when the band area beside the side
// sheet is narrower than it. An unmeasured band area (0) counts as wide enough.
export function stacks(windowWidth: number, bandArea: number): boolean {
    return windowWidth < STACK_BELOW || (bandArea > 0 && bandArea < STACK_BELOW);
}

// The gap kept between a focused row and the drawer's top edge (G36).

export function BandFilterMenu({ filters, onChange }: { filters: BandFilters; onChange: (value: BandFilters) => void }): VNode {
    const [open, setOpen] = useState(false);
    const wrap = useRef<HTMLDivElement>(null);
    const trigger = useRef<HTMLButtonElement>(null);
    const items = useRef<HTMLButtonElement[]>([]);
    useEffect(() => {
        if (!open) return;
        items.current[0]?.focus();
        const outside = (event: MouseEvent): void => {
            if (!wrap.current?.contains(event.target as Node)) setOpen(false);
        };
        document.addEventListener("mousedown", outside);
        return () => document.removeEventListener("mousedown", outside);
    }, [open]);
    return (
        <div class="rd-menu-wrap rd-band-filters" ref={wrap}>
            <button ref={trigger} type="button" class="rd-btn rd-btn--sm" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
                Filters
            </button>
            {open && (
                <div
                    class="rd-menu rd-menu--start rd-band-filters__menu"
                    role="menu"
                    aria-label="Sprint filters"
                    onKeyDown={(event: KeyboardEvent) => {
                        const index = items.current.indexOf(document.activeElement as HTMLButtonElement);
                        if (event.key === "Escape") {
                            event.preventDefault();
                            setOpen(false);
                            trigger.current?.focus();
                        } else if (event.key === "Tab") {
                            setOpen(false);
                        } else if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
                            event.preventDefault();
                            const next = event.key === "Home" ? 0 : event.key === "End" ? items.current.length - 1 :
                                (index + (event.key === "ArrowDown" ? 1 : -1) + items.current.length) % items.current.length;
                            items.current[next]?.focus();
                        }
                    }}
                >
                    {(["hideCompleted", "hideEmpty"] as const).map((key, index) => (
                        <button
                            key={key}
                            ref={(element) => { if (element) items.current[index] = element; }}
                            type="button"
                            role="menuitemcheckbox"
                            aria-checked={filters[key]}
                            class="rd-menu__item rd-band-filters__item"
                            onClick={() => onChange({ ...filters, [key]: !filters[key] })}
                        >
                            <span class="rd-band-filters__check" aria-hidden="true">{filters[key] ? "✓" : ""}</span>
                            {key === "hideCompleted" ? "Hide completed iterations" : "Hide empty iterations"}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}

export function BandPage({ live, backlogWidth, onBacklogWidth, sheetWidth, onSheetWidth, bandFilters: initialFilters, onBandFilters, alertSlot }: BandPageProps): VNode {
    const repo: Repo | null = useRepo();
    const [attempt, setAttempt] = useState<number>(0);
    const [switching, setSwitching] = useState<{ status: "idle" } | { status: "saving" } | { status: "failed"; cause: SwitchCause }>({ status: "idle" });
    const [filter, setFilter] = useState<string>("");
    const [bandFilters, setFilters] = useState<BandFilters>(initialFilters ?? DEFAULT_BAND_FILTERS);
    const setBandFilters = (value: BandFilters): void => {
        setFilters(value);
        onBandFilters?.(value);
    };
    // The carry-over band's collapsed state: read once from the host's store, written on each toggle (epic #324, D5).
    const [carryCollapsed, setCarryCollapsedState] = useState<boolean>(false);
    useEffect(() => {
        let live_: boolean = true;
        void live.prefs?.get(CARRY_COLLAPSED).then((value: unknown) => {
            if (live_) {
                setCarryCollapsedState(readCarryCollapsed(value));
            }
        });
        return () => {
            live_ = false;
        };
    }, [live.prefs]);
    const toggleCarry = (): void => {
        const next: boolean = !carryCollapsed;
        setCarryCollapsedState(next);
        void live.prefs?.set(CARRY_COLLAPSED, next);
    };
    const { state, sync, progress, refresh, cached, choiceUnknown, fromSaved, moved, written: editedGitHub, edit, addSprint, addMilestone } = useGroomingLoad(live, repo, attempt);
    // A fresh sync's answer is also an answer to the shell's choice read (D8). A remembered copy is not.
    const choice = useContext(ChoiceContext);
    useEffect(() => {
        if (repo && sync?.ok && refresh === null) {
            choice?.report(repo, sync.onRaiden);
        }
    }, [sync?.ok === true && sync.onRaiden, refresh === null, repo?.owner, repo?.name]);
    // The sprint form for a new sprint, open or closed (story #122).
    const [creating, setCreating] = useState<boolean>(false);
    // The milestone form, open or closed (story #216).
    const [creatingMilestone, setCreatingMilestone] = useState<boolean>(false);
    // The Raiden sprint whose form is open for an edit, if any (story #123).
    const [editing, setEditing] = useState<string | null>(null);
    // Effects run after the browser paints, so this marks when the bands or the failure are on screen.
    // Remembered bands count as shown at once; `loadShown` marks the fresh bands or the failure.
    useEffect(() => {
        if (state === null) {
            return;
        }
        if (refresh?.status === "running") {
            logTiming("bands from cache", { fromNavigationMs: Math.round(now()) });
        } else {
            loadShown(refresh === null && state.ok, cached);
        }
    }, [state, refresh?.status]);
    const pageRef = useRef<HTMLElement>(null);
    const bodyRef = useRef<HTMLDivElement>(null);
    // The band area: the goal column, the divider and the backlog column, without the side sheet.
    const bandsRef = useRef<HTMLDivElement>(null);
    const [space, setSpace] = useState<number>(0);
    const [bodyWidth, setBodyWidth] = useState<number>(0);
    const [stacked, setStacked] = useState<boolean>(stacks(window.innerWidth, 0));
    const scrollRef = useRef<HTMLDivElement>(null);
    const [drawer, setDrawer] = useState<boolean>(window.innerWidth < STACK_BELOW);
    useEffect(() => {
        const measure = (): void => {
            setSpace(bandsRef.current?.getBoundingClientRect().width ?? 0);
            setBodyWidth(bodyRef.current?.getBoundingClientRect().width ?? 0);
            setStacked(stacks(window.innerWidth, bandsRef.current?.getBoundingClientRect().width ?? 0));
            setDrawer(window.innerWidth < STACK_BELOW);
        };
        measure();
        window.addEventListener("resize", measure);
        const observer: ResizeObserver | null = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
        if (observer && bandsRef.current) {
            observer.observe(bandsRef.current);
        }
        if (observer && bodyRef.current) {
            observer.observe(bodyRef.current);
        }
        return () => {
            window.removeEventListener("resize", measure);
            observer?.disconnect();
        };
    }, []);
    // Keep the backlog's default width while the side sheet changes the band area. Recalculate
    // it when the page itself changes width, so the initial goal/backlog share stays responsive.
    const defaultBacklog = useRef<{ bodyWidth: number; width: number } | null>(null);
    if (space > 0 && (defaultBacklog.current === null || (bodyWidth > 0 && defaultBacklog.current.bodyWidth !== bodyWidth))) {
        defaultBacklog.current = { bodyWidth, width: Math.round(space * (1 - GOAL_SHARE)) - DIVIDER_W };
    }
    const defaultWidth: number = defaultBacklog.current?.width ?? DEFAULT_BACKLOG_WIDTH;
    const shownWidth: number = fit(backlogWidth ?? defaultWidth, space);
    const { min, max } = limits(space);
    const sheetMax: number = bodyWidth > 0 ? Math.max(MIN_SHEET_WIDTH, bodyWidth - MIN_BAND_AREA - DIVIDER_W) : FALLBACK_SHEET_MAX;
    const shownSheetWidth: number = Math.min(sheetMax, Math.max(MIN_SHEET_WIDTH, sheetWidth ?? DEFAULT_SHEET_WIDTH));
    // Epic #229: with the room, the Issue View sheet is a fourth grid track right of the side sheet.
    const issue = useIssueLayout();
    const issueOpen: boolean = issue?.open === true;
    const asColumn: boolean = !drawer && isColumn(bodyWidth, shownSheetWidth);
    const issueMax: number = columnMax(bodyWidth, shownSheetWidth);
    const setHosted = issue?.host;
    useLayoutEffect(() => {
        setHosted?.(true);
        return () => setHosted?.(false);
    }, [setHosted]);
    const issueColumnWidth: number = fitIssueWidth(issue?.width, issueMax);
    const issues: LiveIssue[] = state?.ok ? state.issues : [];
    // Each row's GitHub sprint, and its band as loaded: Raiden's sprint when it holds one, else
    // GitHub's (stories #114, #115, D4, D7).
    const github: Map<string, string | null> = useMemo(
        () => (sync?.ok ? assignBands(issues, sync.sprints, sync.source) : new Map()),
        [issues, sync],
    );
    // The lead's confirmed moves stay on top, so an answer read before them does not undo them.
    const loaded: Map<string, string | null> = useMemo(() => {
        const bands: Map<string, string | null> = sync?.ok ? shownBands(github, sync.sprints, sync.assignments, sync.source !== null) : new Map();
        for (const [id, band] of moved) {
            if (bands.has(id)) {
                bands.set(id, band);
            }
        }
        return bands;
    }, [github, sync, moved]);
    // The lead's order inside each band, in page memory only, kept with the repository and person.
    const orderKey: string = JSON.stringify([live.login, repo?.owner, repo?.name]);
    const [orders, setOrders] = useState<{ key: string; bands: Record<string, string[]> }>({ key: orderKey, bands: {} });
    // Epic #149, D8, D9; epic #159, D7: every band, a project sprint's too, starts from its saved
    // order, and each change of its order is saved.
    const orderSaves: OrderSaves = useOrderSaves(live.gateway, repo, orderKey);
    const bandOrder = (band: string): string[] | null =>
        (orders.key === orderKey ? orders.bands[band] : undefined) ?? (sync?.ok ? (sync.orders.get(band) ?? null) : null);
    const setBandOrder = (band: string, ids: string[]): void => {
        setOrders((o) => ({ key: orderKey, bands: { ...(o.key === orderKey ? o.bands : {}), [band]: ids } }));
        if (mayEdit) {
            orderSaves.save(band, ids);
            edit({ kind: "order", band, ids });
        }
    };
    // The row that takes focus once the next render shows it in its new band.
    const [refocus, setRefocus] = useState<string | null>(null);
    // Sprint moves, saved one at a time per row in Raiden's records (story #114, D6).
    // The edit gate (epic #253, D5): every write waits for the fresh set, so no change is made against
    // last-seen data. Moves turn on at the swap with no action from the lead.
    const isEditor: boolean = sync?.ok === true && sync.mayEdit;
    const mayEdit: boolean = editsOpen(isEditor, refresh);
    const waiting: string | undefined = isEditor && !mayEdit ? WAITING_NOTE : undefined;
    // Each row's GitHub sprint after a confirmed GitHub write, kept with the repository and person,
    // so the out-of-sync flag compares against it (epic #149, D6, G15).
    const [written, setWritten] = useState<{ key: string; github: Map<string, string | null> }>({ key: orderKey, github: new Map() });
    const { bands: assigned, moveAll, notice, dismissError, saving } = useMoves({
        gateway: live.gateway,
        repo,
        pageKey: orderKey,
        loaded,
        // A saved sprint or milestone rebuilds `loaded`, and a fresh answer replaces the remembered
        // one. Neither starts a new book, so moves survive both.
        loadKey: [],
        mayEdit,
        numberOf: (id: string) => issues.find((i) => i.id === id)?.number ?? null,
        onSaved: (id: string, band: string | null, github?: string | null) => edit({ kind: "move", id, band, github }),
        onGitHub: (key: string, id: string, sprint: string | null) =>
            setWritten((w) => ({ key, github: new Map(w.key === key ? w.github : []).set(id, sprint) })),
        // Focus stays on the row wherever it shows, also after a rollback took it from the lead (D6).
        onRollback: (id: string) => {
            const active: Element | null = document.activeElement;
            if (active === null || active === document.body || active.closest(".rd-lb-row")?.getAttribute("data-id") === id) {
                setRefocus(id);
            }
        },
    });
    // Sprint drops (epic #311, D9): a drop shows at once and is saved in the background. The lead's
    // saved choices decide each sprint's place before its dates do (D3).
    const places: SprintPlaces = useSprintPlaces({
        gateway: live.gateway,
        repo,
        pageKey: orderKey,
        saved: sync?.ok ? sync.placements : NO_CHOICES,
        mayEdit,
        nameOf: (id: string) => (sync?.ok ? sync.sprints.find((s: Sprint) => s.id === id)?.name : undefined) ?? "the sprint",
        onSaved: (sprint: string, milestone: string | null) => edit({ kind: "place", sprint, milestone }),
    });
    const placed: BandEntry[] = useMemo(() => (sync?.ok ? placeSprints(sync.sprints, sync.milestones, places.choices) : []), [sync, places.choices]);
    // The sprint an editor is dragging now, and the milestone group the drag is over.
    const sprintDrag = useRef<string | null>(null);
    const [draggedSprint, setDraggedSprint] = useState<string | null>(null);
    const [overMilestone, setOverMilestone] = useState<string | null>(null);
    const sheetEdit = useRef(edit);
    sheetEdit.current = edit;
    // Only a fresh sync gives the sheet sprint data: a remembered answer may name a project the
    // repository no longer uses, and the sheet reads values from the source it is given (D4, G12).
    const sheetSprintData: IssueSprintData | null = useMemo(() => sync?.ok && refresh === null
        ? { issues, assigned, sync, mayEdit, onMoved: (id: string, sprint: string, github?: string | null) => sheetEdit.current({ kind: "move", id, band: sprint, github }) }
        : null, [issues, assigned, sync, mayEdit, refresh === null]);
    useEffect(() => {
        issue?.sprintData(sheetSprintData);
        return () => issue?.sprintData(null);
    }, [issue?.sprintData, sheetSprintData]);
    // After a move between bands, focus follows the row into its new band (G16, G17).
    useEffect(() => {
        if (refocus !== null) {
            pageRef.current?.querySelector<HTMLElement>(`.rd-lb-row[data-id="${CSS.escape(refocus)}"] .rd-ref`)?.focus();
            setRefocus(null);
        }
    }, [refocus, assigned]);
    // The unsynced-with-GitHub flag: a row whose shown band differs from its GitHub sprint names
    // that sprint, or says GitHub has none. Rows that agree carry no flag (story #115, D4, G9).
    const flags: Map<string, string> = useMemo(() => {
        const names: Map<string, string> = new Map((sync?.ok ? sync.sprints : []).map((s: Sprint) => [s.id, s.name]));
        const out: Map<string, string> = new Map();
        // Story #293, D7, G18: on a Raiden Project Raiden reads no GitHub sprint, so no row carries
        // a mark that compares its sprint with GitHub.
        if (sync?.ok && (sync.onRaiden || choiceUnknown)) {
            return out;
        }
        const confirmed: Map<string, string | null> = new Map([...editedGitHub, ...(written.key === orderKey ? written.github : [])]);
        for (const [id, band] of assigned) {
            const theirs: string | null = confirmed.has(id) ? confirmed.get(id)! : (github.get(id) ?? null);
            if (band !== theirs) {
                out.set(id, theirs === null ? "In GitHub: no sprint" : `In GitHub: ${names.get(theirs) ?? theirs}`);
            }
        }
        return out;
    }, [assigned, github, sync, written, editedGitHub, orderKey, choiceUnknown]);
    // A band's shown name, for a crumb naming the band its issue sits in (epic #143, D11).
    const bandName = useMemo(() => {
        const names: Map<string, string> = new Map((sync?.ok ? sync.sprints : []).map((s: Sprint) => [s.id, s.name]));
        return (band: string | null): string => (band === null ? "Issues with no sprint" : (names.get(band) ?? band));
    }, [sync]);
    const occupied: Set<string> = useMemo(
        () => new Set([...assigned.values()].filter((band: string | null): band is string => band !== null)),
        [assigned],
    );
    const today: string = localToday();
    // The ended sprints that still hold issues: the carry-over band draws them, not the main bands (epic #324, D1).
    const carrying: Set<string> = useMemo(() => carryingSprints(sync?.ok ? sync.sprints : [], assigned, today), [sync, assigned, today]);
    const carried: CarryGroup[] = useMemo(
        () => (sync?.ok && carrying.size > 0 ? carryGroups(sync.sprints, sync.milestones, places.choices, carrying) : []),
        [sync, places.choices, carrying],
    );
    // The band header's count follows the text filter and leaves out context parents (epic #324, D7).
    const carriedCount: number = useMemo(
        () => carryCount(buildTree(issues), filter, (issue: LiveIssue): boolean => issue.inQuery && carrying.has(assigned.get(issue.id) ?? "")),
        [issues, filter, carrying, assigned],
    );
    // The issue a typed number names, when the page does not show it (epic #312, D1). It is kept out
    // of `issues`, so no count, order or saved backlog ever holds it (D4). It waits for the fresh load.
    const typed: number | null = numberQuery(filter);
    const match: LiveIssue | null = useMemo(() => (typed !== null && repo ? loadedMatch(issues, repo, typed) : null), [issues, repo, typed]);
    const wanted: number | null = state?.ok && sync?.ok && refresh === null && match === null ? typed : null;
    const lookup: Lookup = useFoundIssue(
        live.gateway,
        repo,
        live.login,
        sync?.ok ? sync.source : null,
        wanted,
    );
    const found: LiveIssue | null = lookup.issue;
    const held: string | null = found && sync?.ok ? foundBand(found, sync.sprints, sync.source, sync.assignments, moved) : null;
    const foundRow = (band: string | null): VNode | false => found !== null && held === band && <FoundRow issue={found} current={repo} />;
    // A collapsed carry-over band still shows the sprint that holds the found row or the loaded match.
    // A match that also shows outside the band needs nothing from it.
    const matchBands: Set<string | null> = useMemo(() => (match ? bandsShowing(issues, assigned, match) : new Set()), [issues, assigned, match]);
    const matchCarried: boolean = [...matchBands].every((id) => id !== null && carrying.has(id));
    const carryShown: CarryGroup[] = !carryCollapsed
        ? carried
        : carried.map((g) => ({ ...g, sprints: g.sprints.filter((s) => (found !== null && s.id === held) || (matchCarried && matchBands.has(s.id))) })).filter((g) => g.sprints.length > 0);
    const filtered: BandEntry[] = filterEntries(placed, bandFilters, today, occupied, sync?.ok ? (sync.current?.id ?? null) : null, carrying, held);
    // While a sprint is dragged, every open milestone with a due date shows its header, also one the
    // filters hide, so it can take the drop (epic #311, D6, G20).
    const entries: BandEntry[] = useMemo(() => {
        if (draggedSprint === null) {
            return filtered;
        }
        const shown: Set<BandEntry> = new Set(filtered);
        return placed.filter((e: BandEntry) => shown.has(e) || (e.kind === "milestone" && dueDate(e.milestone) !== null));
    }, [filtered, placed, draggedSprint]);
    const endedSprint = (id: string): Sprint | undefined => (sync?.ok ? sync.sprints.find((s: Sprint) => s.id === id && s.end < today) : undefined);
    // The milestone a sprint shows under now, for a drop on the place it already shows (D7, G23).
    const shownUnder = (sprint: string): string | null => placed.find((e: BandEntry) => e.kind === "sprint" && e.sprint.id === sprint)?.milestone?.id ?? null;
    const dragSprint = (sprint: string) => (on: boolean, dt?: DataTransfer | null): void => {
        if (on && dt) {
            dt.setData(SPRINT_MARKER, sprint);
            dt.effectAllowed = "move";
        }
        sprintDrag.current = on ? sprint : null;
        setDraggedSprint(on ? sprint : null);
        setDragActive(on);
        if (!on) {
            setOverMilestone(null);
        }
    };
    // The drop target of a place: a milestone, or "No milestone" when `milestone` is null (story
    // #314, D6). A milestone with no due date takes no drop, so `dated` is false for it (G22).
    const sprintDropFor = (milestone: string | null, dated: boolean = true): SprintDrop | undefined =>
        mayEdit && dated
            ? {
                  accepts: (dt: DataTransfer | null) => sprintDrag.current !== null && onlySprintMarker(dt),
                  onDrop: (id: string) => {
                      const dragged: string | null = sprintDrag.current;
                      if (dragged !== null && id === dragged) {
                          places.place(dragged, milestone, shownUnder(dragged));
                      }
                      sprintDrag.current = null;
                      setDraggedSprint(null);
                      setDragActive(false);
                  },
                  over: overMilestone === (milestone ?? NO_PLACE),
                  onOver: (on: boolean) => setOverMilestone((was) => (on ? (milestone ?? NO_PLACE) : was === (milestone ?? NO_PLACE) ? null : was)),
              }
            : undefined;
    // The sprints after every due date have no header. When a milestone comes before them, a break
    // marks where they start, so the first one does not read as under that milestone (AC5, G30).
    const firstLoose: number = entries.findIndex((e: BandEntry) => e.kind === "sprint" && e.milestone === null);
    // While a sprint is dragged the "No milestone" place always shows, as the break before the sprints
    // under no milestone, or after the last entry when none is there (story #314, D6, G21).
    const loose: number = draggedSprint !== null ? (firstLoose >= 0 ? firstLoose : entries.length) : firstLoose > 0 ? firstLoose : -1;
    const noMilestone = (): VNode => {
        const drop: SprintDrop | undefined = sprintDropFor(null);
        return (
            <div class={`rd-bands__loose rd-text-axis${drop?.over ? " is-sprint-over" : ""}`} role="separator" {...sprintHandlers(drop)}>
                No milestone
            </div>
        );
    };
    // The hierarchy the page draws, unfiltered and with loops cut: a drop moves the dropped
    // issue's subtree in it (epic #143, D1).
    // Built only when the lead moves a row, so a render pays nothing for it.
    const hierarchy = (): { tree: TreeNode[]; parents: Map<string, string | null> } => {
        const tree: TreeNode[] = buildTree(issues);
        return { tree, parents: parentMap(tree) };
    };
    // Moves the dropped issue's subtree to the band as one drop (D1, D7). A leaf moves alone.
    // Returns the block in hierarchy order and the band's order without it, or null when nothing
    // moved.
    // `roots` are the issues the drop names: one issue, or every row of a header's group (epic #159, D8).
    // `from` is the source band's full order: a header's group keeps it, and rows found only in the
    // hierarchy follow in hierarchy order (epic #159, G14).
    const moveBlock = (id: string, to: string | null, roots: string[] = [id], from: string[] = []): { block: string[]; rest: string[]; parents: Map<string, string | null> } | null => {
        const { tree, parents } = hierarchy();
        const rank = (x: string): number => (from.includes(x) ? from.indexOf(x) : from.length);
        const block: string[] = [...new Set(roots.flatMap((root: string) => subtreeOf(tree, root)))]
            .filter((x: string) => assigned.has(x))
            .sort((a: string, b: string) => rank(a) - rank(b));
        if (moveAll(block, to).length === 0) {
            return null;
        }
        const inBlock: Set<string> = new Set(block);
        const rest: string[] = bandIds(issues, assigned, to, bandOrder(to ?? "")).filter((x: string) => !inBlock.has(x));
        return { block, rest, parents };
    };
    // A block, a lone leaf included, lands directly under its nearest ancestor that shows in the
    // band, when there is one (D6, G13). With Alt+Shift+Up it lands after that ancestor's own rows.
    const underAnchor = (id: string, parents: Map<string, string | null>, block: string[], rest: string[], end: boolean): string[] | null => {
        const anchor: string | null = anchorOf(parents, id, (x: string) => rest.includes(x));
        if (anchor === null) {
            return null;
        }
        const under = (x: string): boolean => anchorOf(parents, x, (y: string) => y === anchor) === anchor;
        return placeBlock(rest, block, anchor, under, end);
    };
    // A dropped block lands at the top of its new band (D8), or under its anchor (epic #143, D6).
    // True when an issue moved.
    const moveTo = (id: string, to: string | null, roots?: string[], from?: string[]): boolean => {
        const moved = moveBlock(id, to, roots, from);
        if (moved === null) {
            return false;
        }
        const { block, rest, parents } = moved;
        setBandOrder(to ?? "", underAnchor(id, parents, block, rest, false) ?? placeBlock(rest, block, null, () => false, false));
        return true;
    };
    // A header dropped on another band moves every row of its group, hidden rows and their child rows
    // included, as one group drop. It lands under the header's named parent when that shows in the
    // band, else at the top (epic #159, D6, D8, G14, G15).
    // `group` is every shown row of the header's group: with a filter on, one shown group can hold
    // several groups of the full list (G10, G14).
    const moveHeader = (first: string, group: string[], from: string | null, to: string | null): void => {
        const items = bandItems(issues, assigned, from, bandOrder(from ?? ""));
        moveTo(first, to, headerBlock(items, group), items.map((i) => i.issue.id));
    };
    // A drop inside the band the drag came from places the whole block at the gap under the marker
    // (epic #159, D3, D5, G10, G11, G13). It writes the band's order and nothing to GitHub (G21).
    // `shown` is the band's shown rows, the rows the gaps sit between (G13).
    const reorder = (drag: DragBlock, key: string | null, before: string | null, shown: string[]): void => {
        const placed: GapPlacement = placeAt(drag, key, before, shown);
        if (placed.kind === "order") {
            setBandOrder(key ?? "", placed.order);
            setRefocus(drag.header ? null : drag.id);
        }
    };
    // Where the drag's block lands at the gap before `before`. A gap among the rows of another
    // parent is refused: a reorder keeps every row under its own parent, and GitHub parents are
    // never written.
    const placeAt = (drag: DragBlock, key: string | null, before: string | null, shown: string[]): GapPlacement => {
        const items = bandItems(issues, assigned, key, bandOrder(key ?? ""));
        return placeAtGap(items, drag.header ? headerBlock(items, drag.group) : blockOf(items, drag.id), before, shown);
    };
    // A parent row dropped inside its own band pulls in its child rows that sit in another band (G23).
    // Its block still lands at the gap under the marker, as any reorder does (epic #159, D5, G10), and
    // each pulled row goes under its own parent inside the block, after that parent's rows. False when
    // no child row sits in another band.
    const pullInto = (id: string, key: string | null, before: string | null, shown: string[]): boolean => {
        const placed: GapPlacement = placeAt({ id, header: false, group: [id] }, key, before, shown);
        if (placed.kind === "refused") {
            return false;
        }
        const { tree, parents } = hierarchy();
        const pulled: string[] = moveAll(
            subtreeOf(tree, id).filter((x: string) => assigned.has(x) && assigned.get(x) !== key),
            key,
        );
        if (pulled.length === 0) {
            return false;
        }
        const items = bandItems(issues, assigned, key, bandOrder(key ?? ""));
        const order: string[] = items.map((i) => i.issue.id);
        let next: string[] = placed.kind === "order" ? placed.order : order;
        for (const x of pulled) {
            const anchor: string | null = anchorOf(parents, x, (y: string) => next.includes(y));
            const under = (y: string): boolean => anchorOf(parents, y, (z: string) => z === anchor) === anchor;
            next = placeBlock(next, [x], anchor, under, true);
        }
        setBandOrder(key ?? "", next);
        setRefocus(id);
        return true;
    };
    // A sheet drop follows the same placement as any drop: the top of the band, or directly
    // under the anchor (epic #143, D6, G13). The insertion marker only shows the target band.
    const moveAt = (id: string, to: string, _at: Insertion): void => void moveTo(id, to);
    // Alt+Shift+Down and Alt+Shift+Up move a row to the next or previous band, at its top or under
    // its anchor (epic #143, D6, G13), in on-screen band order: sprint bands, then the side sheet (D2). Milestone
    // headers and the "No milestone" break are not bands (story #116, D9, G18, G20). A parent
    // takes its subtree, as a drop does (epic #143, D9).
    // An ended sprint takes no moved row (epic #324, D8): the keys leave them out, and a row in the
    // carry-over band steps down to the first shown sprint band and never up.
    const bandKeys: (string | null)[] = [...entries.flatMap((e: BandEntry) => (e.kind === "sprint" && e.sprint.end >= today ? [e.sprint.id] : [])), null];
    const shiftBand = (id: string, by: -1 | 1): void => {
        const from: string | null = assigned.get(id) ?? null;
        const at: number = from !== null && endedSprint(from) !== undefined ? -1 : bandKeys.indexOf(from);
        const to: string | null | undefined = from !== null && endedSprint(from) !== undefined ? (by > 0 ? bandKeys[0] : undefined) : at < 0 ? undefined : bandKeys[at + by];
        if (to === undefined) {
            return;
        }
        const moved = moveBlock(id, to);
        if (moved === null) {
            return;
        }
        const { block, rest, parents } = moved;
        setBandOrder(to ?? "", underAnchor(id, parents, block, rest, by < 0) ?? placeBlock(rest, block, null, () => false, false));
        setRefocus(id);
    };
    // The row an editor is dragging now, and where the drag started. A drop is taken only from it,
    // with only the marker (G6).
    // `band` is the band the drag started in, null for the unplanned list; `header` is set when the
    // whole group under a header is dragged (epic #159, D5, D6).
    const dragging = useRef<(DragBlock & { from: "band" | "sheet"; band: string | null }) | null>(null);
    // The last gap a drag was over in its own band, and whether it was refused.
    const gapRef = useRef<{ band: string; before: string | null; refused: boolean } | null>(null);
    const [over, setOver] = useState<string | null | undefined>(undefined);
    // The insertion marker of a sheet drag: the band, and the shown row it sits before, or the
    // shown row it sits after when it is below the last one (story #138, D6, G12).
    const [mark, setMark] = useState<Insertion | null>(null);
    const markRef = useRef<Insertion | null>(null);
    const showMark = (next: Insertion | null): void => {
        const was: Insertion | null = markRef.current;
        if (was === next || (was && next && was.band === next.band && was.before === next.before && was.after === next.after)) {
            return;
        }
        markRef.current = next;
        setMark(next);
    };
    const dragFrom =
        (from: "band" | "sheet", band: string | null) =>
        (id: string | null, header?: string[]): void => {
            dragging.current = id === null ? null : { id, from, band, header: header !== undefined, group: header ?? [id] };
            gapRef.current = null;
            setDragActive(id !== null);
            if (id === null) {
                setOver(undefined);
                showMark(null);
            }
        };
    const onDragRow = (band: string): ((id: string | null, header?: string[]) => void) | undefined => (mayEdit ? dragFrom("band", band) : undefined);
    const [dragActive, setDragActive] = useState<boolean>(false);
    useEdgeScroll(dragActive, scrollRef);
    const onDragSheetRow = mayEdit ? dragFrom("sheet", null) : undefined;
    // A sheet drag drops at the gap nearest the pointer, by row midpoints. Over the card, or over a
    // band with no shown rows, it drops at the top of the band (D6).
    // A drag inside its own band, the unplanned list included, marks the same way (epic #159, D5, G12).
    const pointAt = (key: string, e: DragEvent): void => {
        const drag = dragging.current;
        if (drag === null || (drag.from !== "sheet" && (drag.band ?? "") !== key)) {
            return;
        }
        const target: Element = e.currentTarget as Element;
        const rows: HTMLElement[] = Array.from(target.querySelectorAll<HTMLElement>(".rd-lb-row"));
        const ids: string[] = rows.map((r: HTMLElement) => r.dataset.id!);
        const onCard: boolean = (e.target as Element | null)?.closest?.(".rd-band__card") != null;
        let insertion: Insertion;
        if (onCard || rows.length === 0) {
            insertion = { band: key, before: rows[0]?.dataset.id ?? null, after: null, shown: ids };
        } else {
            const at: number = gapAt(
                rows.map((r: HTMLElement) => {
                    const box: DOMRect = r.getBoundingClientRect();
                    return box.top + box.height / 2;
                }),
                e.clientY,
            );
            insertion = at < rows.length ? { band: key, before: rows[at]!.dataset.id!, after: null, shown: ids } : { band: key, before: null, after: rows[rows.length - 1]!.dataset.id!, shown: ids };
        }
        // A gap among the rows of another parent takes no drop and shows no marker.
        // The answer is kept while the pointer stays over one gap, so a dragover rebuilds nothing.
        const last = gapRef.current;
        const refused: boolean =
            (drag.band ?? "") === key &&
            (last !== null && last.band === key && last.before === insertion.before
                ? last.refused
                : placeAt(drag, key === "" ? null : key, insertion.before, ids).kind === "refused");
        gapRef.current = { band: key, before: insertion.before, refused };
        if (refused) {
            if (e.dataTransfer) {
                e.dataTransfer.dropEffect = "none";
            }
            setOver(undefined);
            showMark(null);
            return;
        }
        showMark(insertion);
    };
    // An ended sprint takes only a reorder of its own rows (epic #324, D8, G17).
    const dropFor = (key: string | null): BandDrop | undefined =>
        mayEdit
            ? {
                  accepts: (dt: DataTransfer | null) => {
                      const target: Sprint | undefined = key === null ? undefined : endedSprint(key);
                      return dragging.current !== null && onlyMarker(dt) && (target === undefined || dropAllowed(target, dragging.current.band, today));
                  },
                  onPoint: (e: DragEvent) => pointAt(key ?? "", e),
                  onDrop: (id: string) => {
                      const drag = dragging.current;
                      const at: Insertion | null = markRef.current;
                      if (drag !== null && id !== "" && id === drag.id) {
                          if (drag.band === key) {
                              // Dropped in its own band: a reorder at the marker (D5). A parent row also pulls
                              // in its child rows that sit in another band (G23), and still lands at the marker.
                              // With no marker the gap was refused, and nothing changes.
                              if (at !== null && at.band === (key ?? "")) {
                                  if (drag.header || !pullInto(id, key, at.before, at.shown)) {
                                      reorder(drag, key, at.before, at.shown);
                                  }
                              }
                          } else if (drag.header) {
                              moveHeader(id, drag.group, drag.band, key);
                          } else if (drag.from === "sheet" && key !== null && at !== null && at.band === key) {
                              moveAt(id, key, at);
                          } else {
                              moveTo(id, key);
                          }
                      }
                      dragging.current = null;
                      setDragActive(false);
                      setOver(undefined);
                      showMark(null);
                  },
                  over: over === key,
                  onOver: (on: boolean) => {
                      setOver((was) => (on ? key : was === key ? undefined : was));
                      if (!on && markRef.current?.band === (key ?? "")) {
                          showMark(null);
                      }
                  },
              }
            : undefined;
    const anyQuery: boolean = issues.some((i) => i.inQuery);
    const anyMatch: boolean = useMemo(() => filterTree(buildTree(issues), filter).length > 0, [issues, filter]);
    const emptyText: string | null = !anyQuery
        ? "This repository has no open issues."
        : !anyMatch
          ? "No issues match. Clear the filter to show them all."
          : null;
    const count: number = issues.filter((i) => i.inQuery).length;
    const unplanned: number = useMemo(() => bandIds(issues, assigned, null, null).length, [issues, assigned]);
    const newInitiative: string | null = repoPage(repo?.url, "issues/new");
    const nextDates: SprintInput = useMemo(() => nextSprintDates(sync?.ok ? sync.sprints : []), [sync]);
    const newMilestone: VNode | null =
        state?.ok && mayEdit && !creatingMilestone ? (
            <button type="button" class="rd-btn rd-btn--ghost rd-btn--sm rd-bands__new-milestone" onClick={() => setCreatingMilestone(true)}>
                <MilestoneIcon />
                New milestone
            </button>
        ) : null;
    const moveError = state?.ok && !saving && !places.saving ? (notice ?? places.notice) : null;
    const toolbarNotice = (saving ? notice : null) ?? (places.saving ? places.notice : null) ?? orderSaves.notice;
    const warning: "none" | "warning" | "offer" =
        state?.ok && sync?.ok && !fromSaved
            ? warningKind({
                  source: sync.source,
                  ownerUser: sync.ownerUser,
                  onRaiden: sync.onRaiden,
                  mayEdit: sync.mayEdit,
                  hasRaidenSprint: sync.sprints.some((sprint) => !sprint.synced),
              })
            : "none";
    const switchRepo = (): void => {
        if (!repo || switching.status === "saving") {
            return;
        }
        setSwitching({ status: "saving" });
        void switchToRaiden(live.gateway, repo).then((result) => {
            if (result.ok) {
                setSwitching({ status: "idle" });
                edit({ kind: "raiden" });
                // The indicator appears now, with no reload and no new read (G20).
                choice?.report(repo, true);
            } else {
                setSwitching({ status: "failed", cause: result.cause });
            }
        });
    };
    const alert = moveError !== null ? (
        <p class="rd-move-alert rd-bands__notice rd-text-small" role="alert">
            <span>{moveError}</span>
            <button type="button" class="rd-move-alert__close" aria-label="Dismiss error" onClick={() => {
                    dismissError();
                    places.dismissError();
                }}>
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                    <path d="M4 4l8 8M12 4l-8 8" />
                </svg>
            </button>
        </p>
    ) : warning !== "none" ? (
        <p class="rd-move-alert rd-bands__sync-warning rd-text-small" role="status">
            GitHub iteration updates are unavailable. Sprint moves are saved in Raiden only. Raiden’s GitHub App requires a readable
            organization-owned project linked to this repository and cannot access personal projects.
            {warning === "offer" && (
                <>
                    {" "}
                    Manage the project in Raiden instead: sprint changes will not be sent to GitHub, and Raiden offers no way back.{" "}
                    <button type="button" class="rd-btn rd-btn--ghost rd-btn--sm" disabled={switching.status === "saving"} onClick={switchRepo}>
                        Manage the project in Raiden
                    </button>
                    {switching.status === "failed" && <span class="rd-bands__sync-failure"> {SWITCH_CAUSE_TEXT[switching.cause]} Try again.</span>}
                </>
            )}
        </p>
    ) : null;
    return (
        <section class="rd-groom rd-groom--bands" aria-labelledby="rd-groom-title" ref={pageRef}>
            <header class="rd-groom__header">
                <div>
                    <Eyebrow name="Grooming" />
                    <h1 class="rd-text-view-title" id="rd-groom-title">
                        Backlog grooming
                    </h1>
                </div>
            </header>
            {alertSlot && alert ? createPortal(alert, alertSlot) : alert}
            <div class="rd-bands__tools">
                <input
                    class="rd-input"
                    type="search"
                    aria-label="Filter backlog"
                    placeholder="Filter by title or number"
                    value={filter}
                    onInput={(e) => setFilter((e.currentTarget as HTMLInputElement).value)}
                />
                <BandFilterMenu filters={bandFilters} onChange={setBandFilters} />
                {state?.ok && <span class="rd-panel__sub">{`${count} ${count === 1 ? "issue" : "issues"}`}</span>}
                {state?.ok && refresh?.status === "running" && (
                    <span class="rd-bands__notice rd-text-small" role="status">
                        Refreshing from GitHub…
                    </span>
                )}
                {state?.ok && refresh?.status === "failed" && (
                    <p class="rd-bands__notice rd-text-small" role="status" title={MESSAGES[refresh.cause]}>
                        The refresh failed. {MESSAGES[refresh.cause]} These bands may be out of date.{" "}
                        <button type="button" class="rd-btn rd-btn--ghost rd-btn--sm" onClick={() => setAttempt(attempt + 1)}>
                            Try again
                        </button>
                    </p>
                )}
                {state?.ok && toolbarNotice !== null && (
                    <p class="rd-bands__notice rd-text-small" role="status">
                        {toolbarNotice}
                    </p>
                )}
            </div>
            {state?.ok && mayEdit && creatingMilestone && repo && (
                <MilestoneForm
                    key={`${repo.owner}/${repo.name}`}
                    save={(input: MilestoneInput) => createMilestone(live.gateway, repo, input)}
                    onSaved={(milestone: Milestone | null) => {
                        if (milestone !== null) {
                            addMilestone(milestone);
                        }
                        setCreatingMilestone(false);
                    }}
                    onCancel={() => setCreatingMilestone(false)}
                />
            )}
            <div
                class={`rd-groom__body${drawer ? " rd-groom__body--drawer" : ""}${asColumn && issueOpen ? " rd-groom__body--issue" : ""}`}
                ref={bodyRef}
                style={drawer ? undefined : { "--rd-sheet-w": `${shownSheetWidth}px`, "--rd-issue-w": `${issueColumnWidth}px` }}
            >
            <div class="rd-bands-scroll" ref={scrollRef}>
            <div
                class={`rd-bands${stacked ? " rd-bands--stacked" : ""}`}
                ref={bandsRef}
                style={stacked ? undefined : { "--rd-backlog-w": `${shownWidth}px` }}
            >
                {!state?.ok && <LoadStatus state={state} onRetry={() => setAttempt(attempt + 1)} />}
                {state?.ok && (
                    <>
                        {stacked && newMilestone !== null && <div class="rd-bands__stack-head">{newMilestone}</div>}
                        {!stacked && (
                            <>
                                <div class="rd-bands__head">
                                    <div class="rd-bands__col rd-bands__col--goals">
                                        <h2 class="rd-text-axis rd-bands__title">Goals</h2>
                                        {newMilestone}
                                    </div>
                                    <h2 class="rd-text-axis rd-bands__col rd-bands__col--backlog">Backlog</h2>
                                </div>
                                <Divider
                                    width={shownWidth}
                                    min={min}
                                    max={max}
                                    side="right"
                                    defaultWidth={defaultWidth}
                                    onChange={(value: number, final: boolean) => onBacklogWidth?.(value, final)}
                                />
                            </>
                        )}
                        {state.hidden > 0 && (
                            <p class="rd-lb-capped rd-text-small" role="note">
                                {`${state.hidden} ${state.hidden === 1 ? "issue is" : "issues are"} not shown. GitHub search returns at most 1,000 issues. A later Settings page will let you narrow the query.`}
                            </p>
                        )}
                        {state.unreadable !== undefined && state.unreadable > 0 && (
                            <p class="rd-lb-unreadable rd-text-small" role="note">
                                {`${state.unreadable} project ${state.unreadable === 1 ? "item" : "items"} could not be shown. You cannot read ${state.unreadable === 1 ? "its issue" : "their issues"}.`}
                            </p>
                        )}
                        {lookup.failure && <LookupMessage {...lookup.failure} onRetry={lookup.retry} />}
                        {emptyText && !found && <p class="rd-backlog__empty rd-text-small">{emptyText}</p>}
                        {carried.length > 0 && (
                            <section class="rd-carry" data-carry="" aria-label="Carried over from ended sprints">
                                <div class="rd-band__card">
                                    <div class="rd-band__label">
                                        <button type="button" class="rd-btn rd-btn--sm rd-carry__toggle" data-carry-toggle="" aria-expanded={!carryCollapsed} onClick={toggleCarry}>
                                            Carried over
                                            <span class="rd-carry__count" data-carry-count="">{carriedCount}</span>
                                        </button>
                                    </div>
                                </div>
                                {carryShown.length > 0 && (
                                <div class="rd-carry__rows">
                                    {carryShown.map((group: CarryGroup) => (
                                        <div class="rd-carry__group" key={`c:${group.milestone?.id ?? NO_PLACE}`} data-milestone={group.milestone?.id ?? ""}>
                                            <h3 class="rd-carry__milestone rd-text-axis">{group.milestone?.title ?? "No milestone"}</h3>
                                            {group.sprints.map((s: Sprint) => {
                                                const drop: BandDrop | undefined = dropFor(s.id);
                                                return (
                                                    <div
                                                        class={`rd-carry__sprint${drop?.over ? " is-over" : ""}`}
                                                        key={`c:${s.id}`}
                                                        data-sprint={s.id}
                                                        role="group"
                                                        aria-label={s.name}
                                                        {...dropHandlers(drop)}
                                                    >
                                                        <h4 class="rd-carry__name">
                                                            {s.name}
                                                            <span class="rd-band__dates rd-text-small">{`${formatDate(s.start)} – ${formatDate(s.end)}`}</span>
                                                        </h4>
                                                        {foundRow(s.id)}
                                                        <BandRows
                                                            issues={issues}
                                                            band={s.id}
                                                            assigned={assigned}
                                                            filter={filter}
                                                            match={match}
                                                            order={bandOrder(s.id)}
                                                            onOrder={mayEdit ? (ids: string[]) => setBandOrder(s.id, ids) : undefined}
                                                            current={repo}
                                                            onDragRow={onDragRow(s.id)}
                                                            flags={flags}
                                                            onShift={mayEdit ? shiftBand : undefined}
                                                            waiting={waiting}
                                                            mark={mark !== null && mark.band === s.id ? mark.before : undefined}
                                                            bandName={bandName}
                                                        />
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    ))}
                                </div>
                                )}
                            </section>
                        )}
                        {entries.map((entry: BandEntry, at: number) =>
                            entry.kind === "milestone" ? (
                                <MilestoneHeader entry={entry} repo={repo} key={`m:${entry.milestone.id}`} sprintDrop={sprintDropFor(entry.milestone.id, dueDate(entry.milestone) !== null)} />
                            ) : (
                                <Fragment key={`s:${entry.sprint.id}`}>
                                    {at === loose && noMilestone()}
                                    <Band
                                        band={{ sprint: entry.sprint.id }}
                                        drop={dropFor(entry.sprint.id)}
                                        sprintDrop={sprintDropFor(entry.milestone?.id ?? null)}
                                        onDragSprint={mayEdit ? dragSprint(entry.sprint.id) : undefined}
                                        label={progress?.sprint === entry.sprint.id ? `${entry.sprint.name}, current sprint` : entry.sprint.name}
                                        name={entry.sprint.name}
                                        detail={`${formatDate(entry.sprint.start)} – ${formatDate(entry.sprint.end)}`}
                                        progress={progress?.sprint === entry.sprint.id ? progress.progress : null}
                                        onEdit={mayEdit && !entry.sprint.synced ? () => setEditing(entry.sprint.id) : undefined}
                                        form={
                                            mayEdit && !entry.sprint.synced && editing === entry.sprint.id && repo ? (
                                                <SprintForm
                                                    key={`${repo.owner}/${repo.name}#${entry.sprint.id}`}
                                                    title="Edit sprint"
                                                    initial={{ name: entry.sprint.name, start: entry.sprint.start, end: entry.sprint.end }}
                                                    save={(input: SprintInput) => saveSprint(live.gateway, repo, input, entry.sprint.id)}
                                                    onSaved={(sprint: Sprint) => {
                                                        addSprint(sprint);
                                                        setEditing(null);
                                                    }}
                                                    onCancel={() => setEditing(null)}
                                                />
                                            ) : null
                                        }
                                        goal={
                                            sync?.ok && repo ? (
                                                <>
                                                <SprintGoalAndObjectives
                                                    key={`${repo.owner}/${repo.name}#${entry.sprint.id}`}
                                                    goal={{
                                                        gateway: live.gateway,
                                                        repo,
                                                        sprint: entry.sprint.id,
                                                        sprintName: entry.sprint.name,
                                                        saved: sync.goals[entry.sprint.id] ?? "",
                                                        mayEdit,
                                                        onSaved: (text: string) => edit({ kind: "goal", sprint: entry.sprint.id, text }),
                                                    }}
                                                    objectives={{
                                                        gateway: live.gateway,
                                                        repo,
                                                        sprint: entry.sprint.id,
                                                        sprintName: entry.sprint.name,
                                                        saved: sync.objectives[entry.sprint.id] ?? NO_OBJECTIVES,
                                                        limit: sync.objectiveLimit,
                                                        mayEdit,
                                                        login: live.login,
                                                        onSaved: (items) => edit({ kind: "objectives", sprint: entry.sprint.id, items }),
                                                    }}
                                                />
                                                </>
                                            ) : null
                                        }
                                    >
                                        {foundRow(entry.sprint.id)}
                                        <BandRows
                                            issues={issues}
                                            band={entry.sprint.id}
                                            assigned={assigned}
                                            filter={filter}
                                            match={match}
                                            order={bandOrder(entry.sprint.id)}
                                            onOrder={mayEdit ? (ids: string[]) => setBandOrder(entry.sprint.id, ids) : undefined}
                                            current={repo}
                                            onDragRow={onDragRow(entry.sprint.id)}
                                            flags={flags}
                                            onShift={mayEdit ? shiftBand : undefined}
                                            waiting={waiting}
                                            mark={mark !== null && mark.band === entry.sprint.id ? mark.before : undefined}
                                            bandName={bandName}
                                        />
                                    </Band>
                                </Fragment>
                            ),
                        )}
                        {loose === entries.length && noMilestone()}
                        {mayEdit && repo && (
                            <div class="rd-bands__add">
                                {creating ? (
                                    <SprintForm
                                        key={`${repo.owner}/${repo.name}`}
                                        title="New sprint"
                                        initial={nextDates}
                                        save={(input: SprintInput) => saveSprint(live.gateway, repo, input)}
                                        onSaved={(sprint: Sprint) => {
                                            addSprint(sprint);
                                            setCreating(false);
                                        }}
                                        onCancel={() => setCreating(false)}
                                    />
                                ) : (
                                    <button type="button" class="rd-bands__new-sprint" onClick={() => setCreating(true)}>
                                        <PlusIcon />
                                        <span class="rd-bands__new-label">New sprint</span>
                                        {nextDates.start !== "" && (
                                            <span class="rd-bands__new-dates rd-text-small">{`${formatDate(nextDates.start)} – ${formatDate(nextDates.end)}`}</span>
                                        )}
                                    </button>
                                )}
                            </div>
                        )}
                    </>
                )}
            </div>
            </div>
            {state?.ok && !drawer && (
                <Divider
                    width={shownSheetWidth}
                    min={MIN_SHEET_WIDTH}
                    max={sheetMax}
                    side="right"
                    defaultWidth={DEFAULT_SHEET_WIDTH}
                    label="Resize unplanned issues"
                    onChange={(value: number, final: boolean) => onSheetWidth?.(value, final)}
                />
            )}
            {state?.ok && (
                <SideSheet
                    drop={dropFor(null)}
                    drawer={drawer}
                    action={
                        newInitiative !== null ? (
                            <ExternalLink class="rd-backlog__new rd-text-small" href={newInitiative}>
                                New initiative
                                <ExternalIcon />
                            </ExternalLink>
                        ) : null
                    }
                >
                    {foundRow(null)}
                    <BandRows
                        issues={issues}
                        band={null}
                        assigned={assigned}
                        filter={filter}
                        match={match}
                        order={bandOrder("")}
                        onOrder={mayEdit ? (ids: string[]) => setBandOrder("", ids) : undefined}
                        current={repo}
                        onDragRow={onDragSheetRow}
                        flags={flags}
                        onShift={mayEdit ? shiftBand : undefined}
                        waiting={waiting}
                        mark={mark !== null && mark.band === "" ? mark.before : undefined}
                        empty={found !== null && held === null ? undefined : <SheetEmpty total={unplanned} />}
                        bandName={bandName}
                    />
                </SideSheet>
            )}
            {issue?.sheet(asColumn ? { max: issueMax } : null) ?? null}
            </div>
        </section>
    );
}
