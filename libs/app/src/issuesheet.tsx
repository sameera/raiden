import { createContext } from "preact";
import type { ComponentChildren, VNode } from "preact";
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import type { GitHubFailureKind, GitHubResult } from "@raiden/shared";
import { cleanBody } from "./cleanbody.ts";
import { useGateway, type GitHubGateway } from "./gateway.ts";
import { useRepo, WithRepo, type Repo } from "./repo.tsx";
import { Divider } from "./grooming.tsx";
import { ExternalLink, IssueLink, RefRepo, refParts, type RefParts } from "./links.tsx";
import type { LiveIssue } from "./backlogload.ts";
import type { Sprint, SyncLoad } from "./groomingsync.ts";
import { loadSprintValues } from "./sprintvalues.ts";
import { saveMove, MOVE_CAUSE_TEXT, SAVE_LIMIT } from "./moves.ts";
import { assignBands, shownBands } from "./bandrows.tsx";
import { createLimiter, type Limiter } from "./subtree.ts";
import { WorkItemIcon, issueKind, type WorkItemKind } from "./workitemicon.tsx";
import { loadRelations, parentState, type ParentState, type RelationsRead } from "./relations.ts";
import { NexusLabels, nexusLabels, ParentLine, StateBadge, stateText } from "./issuestrip.tsx";
import { BlockedByValue, IssueFacts, blockedByFact, sprintAnswer, type BlockedByFact, type SprintAnswer } from "./issuefacts.tsx";
import { IssueDeps, type ShownNode } from "./issuedeps.tsx";
import { IssueTrail, popTrail, pushTrail, type TrailEntry } from "./issuetrail.tsx";
import { IssueTabPanel, IssueTabs, planningTabCount, subIssueCount, subIssueProgress, type SubIssueProgress, type TabCount, type TabId } from "./issuetabs.tsx";
import { HistoryPanel, useIssueHistory, type IssueHistory } from "./historytab.tsx";
import { CommentsPanel, useIssueComments, type IssueComments } from "./commentstab.tsx";
import { commentCount } from "./comments.ts";
import { localToday } from "./progress.ts";

export interface IssueSprintData {
    issues: LiveIssue[];
    assigned: Map<string, string | null>;
    // The sprints the page saved since its last sync, for issues the backlog did not load too
    // (epic #373, D11).
    moved?: Map<string, string | null>;
    sync: Extract<SyncLoad, { ok: true }>;
    // The page's edit gate: false for a non-editor and while last-seen data shows (epic #253, D5, G9).
    mayEdit: boolean;
    onMoved: (id: string, sprint: string, github?: string | null) => void;
    // Hears that the lead is about to give the issue a sprint. Resolves when the save may be sent,
    // with the way to take it back if the save fails (epic #373, G9).
    onGiving?: (id: string, sprint: string) => Promise<() => void>;
}

// The issue the sheet is opened for: its repository ("owner/name"), its number, the title Raiden
// already shows and the address of its GitHub page (story #220, D1, D3).
export interface SheetTarget {
    repo: string;
    num: number;
    title: string;
    href: string;
}

export interface IssueSheetApi {
    // `scope` is the repository the sheet sees as current: the origin scope of the row that opened it
    // (epic #337, D9). Unset, the sheet follows the shell's repository. `data` is that scope's own
    // sprint data, given with the scope where no page reports any (All Projects, 341:AC3).
    open(target: SheetTarget, opener: HTMLElement, scope?: Repo, data?: IssueSprintData): void;
}

const IssueSheetContext = createContext<IssueSheetApi | undefined>(undefined);

// Makes every issue reference inside open its sheet in `repo`'s scope (epic #337, D9), with that
// scope's sprint data when given, so the sheet's Sprint fact reads as on the scope's own page.
export function SheetScope({ repo, sprintData, children }: { repo: Repo; sprintData?: IssueSprintData; children: ComponentChildren }): VNode {
    const api: IssueSheetApi | undefined = useContext(IssueSheetContext);
    const scoped = useMemo<IssueSheetApi | undefined>(
        () => (api ? { open: (target: SheetTarget, opener: HTMLElement) => api.open(target, opener, repo, sprintData) } : undefined),
        [api, repo.owner, repo.name, repo.url, sprintData],
    );
    return <IssueSheetContext.Provider value={scoped}>{children}</IssueSheetContext.Provider>;
}

// Set when the page can read GitHub. Without it an issue reference is only a link.
export function useIssueSheet(): IssueSheetApi | undefined {
    return useContext(IssueSheetContext);
}

// The Issue View sheet's width (epic #229). One width, the lead's choice, serves both layouts. The
// shown width is that choice fitted to the room the layout has.
export const MIN_ISSUE_WIDTH: number = 360;
export const DEFAULT_ISSUE_WIDTH: number = 520;
// The room the bands keep as a column layout, and the Unplanned side sheet's divider beside them.
export const BAND_ROOM_MIN: number = 800;
const GRID_DIVIDER: number = 16;

export function fitIssueWidth(preferred: number | undefined, max: number): number {
    return Math.min(Math.max(max, MIN_ISSUE_WIDTH), Math.max(MIN_ISSUE_WIDTH, preferred ?? DEFAULT_ISSUE_WIDTH));
}

// The room a column layout has for the sheet: what is left of the Grooming width after the
// Unplanned side sheet, its divider and the bands' minimum (G6).
export function columnMax(groomingWidth: number, unplannedWidth: number): number {
    return groomingWidth - unplannedWidth - GRID_DIVIDER - BAND_ROOM_MIN;
}

// G1, D1, D2: the sheet is a column when the bands would still keep their room with the sheet at its
// default width, never the lead's width, so a drag cannot change the layout.
export function isColumn(groomingWidth: number, unplannedWidth: number): boolean {
    return groomingWidth > 0 && groomingWidth - unplannedWidth - GRID_DIVIDER - DEFAULT_ISSUE_WIDTH >= BAND_ROOM_MIN;
}

// What the Grooming page tells the sheet when it lays it out as a column: the room it has.
export interface IssueColumn {
    max: number;
}

interface IssueLayout {
    open: boolean;
    width: number | undefined;
    // The sheet as a node the Grooming page places in its own grid, in both layouts (D3, D5). The
    // page reports whether it hosts the sheet; while none does, the provider places it itself.
    sheet(column: IssueColumn | null): VNode | null;
    host(hosted: boolean): void;
    sprintData(data: IssueSprintData | null): void;
}

const IssueLayoutContext = createContext<IssueLayout | undefined>(undefined);

// Read by the Grooming page: whether a sheet is open, the lead's width, and the sheet to place.
// Outside a provider there is no sheet.
export function useIssueLayout(): IssueLayout | undefined {
    return useContext(IssueLayoutContext);
}

const REPO_NAME: RegExp = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

const REASONS: Record<GitHubFailureKind, string> = {
    "sign-in-needed": "Your sign-in has ended. Sign in again to read it.",
    permission: "You may not have permission to read it, or Raiden cannot access its repository.",
    network: "The network request failed.",
    "rate-limit": "GitHub's rate limit was reached. Try again later.",
    other: "GitHub did not return the issue.",
};

interface IssueRead {
    id: string | null;
    title: string;
    state: string;
    reason: string | null;
    html: string;
    kind: WorkItemKind | null;
    nexus: string[];
    // The issue read names a parent, whether or not the lead can read it.
    parentNamed: boolean;
    // When GitHub says the issue closed, or null.
    closedAt: string | null;
    // GitHub's count of comments, or null when it gave none.
    comments: number | null;
    // The author's login, or "ghost" for a deleted account, as a comment's author reads.
    author: string;
    assignees: string[];
}

function loginOf(user: unknown): string | null {
    const login: unknown = (user as { login?: unknown } | null | undefined)?.login;
    return typeof login === "string" ? login : null;
}

function readIssue(result: GitHubResult): IssueRead | null {
    if (!result.ok || typeof result.body !== "object" || result.body === null) {
        return null;
    }
    const b = result.body as { node_id?: unknown; title?: unknown; state?: unknown; state_reason?: unknown; body_html?: unknown; type?: unknown; labels?: unknown; parent_issue_url?: unknown; closed_at?: unknown; comments?: unknown; user?: unknown; assignees?: unknown };
    if (typeof b.title !== "string" || typeof b.state !== "string") {
        return null;
    }
    return {
        id: typeof b.node_id === "string" ? b.node_id : null,
        title: b.title,
        state: b.state,
        reason: typeof b.state_reason === "string" ? b.state_reason : null,
        html: typeof b.body_html === "string" ? b.body_html : "",
        kind: issueKind(b.type, b.labels),
        nexus: nexusLabels((Array.isArray(b.labels) ? (b.labels as unknown[]) : []).map((l) => (l as { name?: unknown } | null)?.name).filter((n): n is string => typeof n === "string")),
        parentNamed: typeof b.parent_issue_url === "string",
        closedAt: typeof b.closed_at === "string" ? b.closed_at : null,
        comments: typeof b.comments === "number" ? b.comments : null,
        author: loginOf(b.user) ?? "ghost",
        assignees: (Array.isArray(b.assignees) ? (b.assignees as unknown[]) : []).map(loginOf).filter((n): n is string => n !== null),
    };
}

// Why the sub-issue read failed, said of the sub-issues where the issue's own reason says "it".
const CHILD_REASONS: Record<GitHubFailureKind, string> = {
    ...REASONS,
    permission: "You may not have permission to read them, or Raiden cannot access their repository.",
    other: "GitHub did not return them.",
};

// One direct sub-issue: where it lives, its number, title, state and kind (story #240, D1).
interface Child {
    id: string | null;
    repo: string;
    num: number;
    title: string;
    state: string;
    href: string;
    kind: WorkItemKind | null;
}

// The sub-issue count GitHub gives inside the issue read, or null when it gave none (D1).
function subIssueTotal(result: GitHubResult): number | null {
    const body = result.ok && typeof result.body === "object" && result.body !== null ? (result.body as { sub_issues_summary?: { total?: unknown } }) : null;
    const total: unknown = body?.sub_issues_summary?.total;
    return typeof total === "number" ? total : null;
}

// The listed children, or null when the answer is not a list of issues.
function readChildren(result: GitHubResult): Child[] | null {
    if (!result.ok || !Array.isArray(result.body)) {
        return null;
    }
    const out: Child[] = [];
    for (const item of result.body as unknown[]) {
        const c = item as { node_id?: unknown; number?: unknown; title?: unknown; state?: unknown; html_url?: unknown; repository_url?: unknown; type?: unknown; labels?: unknown } | null;
        if (!c || typeof c.number !== "number" || typeof c.title !== "string" || typeof c.state !== "string" || typeof c.html_url !== "string") {
            return null;
        }
        const fromUrl: RegExpMatchArray | null = typeof c.repository_url === "string" ? c.repository_url.match(/\/repos\/([^/]+\/[^/]+)$/) : c.html_url.match(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/issues\//);
        if (!fromUrl || !REPO_NAME.test(fromUrl[1]!)) {
            return null;
        }
        out.push({ id: typeof c.node_id === "string" ? c.node_id : null, repo: fromUrl[1]!, num: c.number, title: c.title, state: c.state, href: c.html_url, kind: issueKind(c.type, c.labels) });
    }
    return out;
}

type ChildLoad = { status: "none" } | { status: "loading" } | { status: "failed"; message: string } | { status: "done"; children: Child[] };

type Load = { status: "loading" } | { status: "failed"; message: string } | { status: "done"; read: IssueRead; subIssues: number | null };

// The cleaned body, inserted as nodes Raiden made, never as the markup the body wrote (D4).
function Body({ html }: { html: string }): VNode {
    const host = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const el: HTMLDivElement | null = host.current;
        if (el) {
            el.replaceChildren(cleanBody(html, el.ownerDocument));
        }
    }, [html]);
    return <div class="rd-issue-sheet__body" ref={host} />;
}

interface Shown {
    target: SheetTarget;
    opener: HTMLElement;
    // The issues Back returns to, the last one first (epic #296, D5).
    trail: TrailEntry[];
    // The scope the sheet opened in. It stays for every issue reached from inside the sheet (D9).
    scope?: Repo;
    // The scope's own sprint data, kept with the scope. It wins over the page's (epic #337, D9).
    data?: IssueSprintData;
    // What the sheet read of this issue, noted for the trail. It redraws nothing.
    read?: { title: string; kind: WorkItemKind | null };
}

// D4: the element focus returns to on close. A request from inside the sheet keeps the first opener,
// because the clicked link leaves the page; a request from outside sets a new one.
export function keepOpener(held: HTMLElement | undefined, requested: HTMLElement, fromInside: boolean): HTMLElement {
    return fromInside && held ? held : requested;
}

interface Slot {
    left: number;
    top: number;
    width: number;
    height: number;
}

// Below this window width the issue sheet covers the window.
const WIDE_MIN: number = 760;

function measureSlot(): Slot | null {
    const side: HTMLElement | null = document.querySelector<HTMLElement>(".rd-sheet:not(.rd-sheet--drawer)");
    if (!side || window.innerWidth < WIDE_MIN) {
        return null;
    }
    const r: DOMRect = side.getBoundingClientRect();
    return r.width > 0 ? { left: r.left, top: r.top, width: r.width, height: r.height } : null;
}

// Where an overlay sits at wide widths: the Unplanned side sheet's box. Followed on window resize
// and on the side sheet's resize. In column layout the grid places the sheet and nothing is measured.
function useSlot(measure: boolean): { slot: Slot | null; windowWidth: number } {
    const [state, setState] = useState<{ slot: Slot | null; windowWidth: number }>(() => ({
        slot: measure ? measureSlot() : null,
        windowWidth: window.innerWidth,
    }));
    useLayoutEffect(() => {
        const update = (): void => setState({ slot: measure ? measureSlot() : null, windowWidth: window.innerWidth });
        update();
        window.addEventListener("resize", update);
        const watched: HTMLElement | null = measure ? document.querySelector<HTMLElement>(".rd-sheet") : null;
        const observer: ResizeObserver | null = watched && typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
        if (watched) {
            observer?.observe(watched);
        }
        return () => {
            window.removeEventListener("resize", update);
            observer?.disconnect();
        };
    }, [measure]);
    return state;
}

// The time the sheet shows one issue to one person (epic #438, D3). A tab or layout change keeps it.
interface Visit {
    shown: Shown;
    target: SheetTarget;
    person: string | undefined;
    // How many changes of person an answer has shown.
    changes: number;
    // True while a sign-in check runs after such a change. Nothing is read then (D13).
    paused: boolean;
}

interface IssueReads {
    load: Load;
    kids: ChildLoad;
    relations: RelationsRead | null;
}

const LOADING: Load = { status: "loading" };
const NO_KIDS: ChildLoad = { status: "none" };

// The reads of the shown issue. They are held above the sheet, so a page that moves the sheet reads
// nothing again. Each answer is kept with its visit: in any other visit it counts as not there.
function useIssueReads(gateway: GitHubGateway | undefined, visit: Visit | null): IssueReads {
    const [heldLoad, setLoad] = useState<{ of: Visit; load: Load } | null>(null);
    const [heldKids, setKids] = useState<{ of: Visit; kids: ChildLoad } | null>(null);
    const [heldRelations, setRelations] = useState<{ of: Visit; read: RelationsRead } | null>(null);
    useEffect(() => {
        let live: boolean = true;
        setLoad(null);
        setKids(null);
        setRelations(null);
        if (!gateway || !visit || visit.paused) {
            return;
        }
        const { shown, target } = visit;
        if (!REPO_NAME.test(target.repo)) {
            setLoad({ of: visit, load: { status: "failed", message: REASONS.other } });
            return;
        }
        const showKids = (kids: ChildLoad): void => setKids({ of: visit, kids });
        void loadRelations(gateway, target.repo, target.num).then((read: RelationsRead) => {
            if (live) {
                setRelations({ of: visit, read });
            }
        });
        gateway.request({ path: `/repos/${target.repo}/issues/${target.num}`, accept: "html" }).then(
            (result: GitHubResult) => {
                if (!live) {
                    return;
                }
                const read: IssueRead | null = readIssue(result);
                const total: number | null = subIssueTotal(result);
                if (read) {
                    shown.read = { title: read.title, kind: read.kind };
                }
                setLoad({ of: visit, load: read ? { status: "done", read, subIssues: total } : { status: "failed", message: result.ok ? REASONS.other : REASONS[result.kind] } });
                // D1: a second, separate read, skipped when GitHub counts no sub-issues. A late
                // answer for an issue no longer shown is dropped with the issue read's.
                if (!read || total === 0) {
                    return;
                }
                showKids({ status: "loading" });
                gateway.request({ path: `/repos/${target.repo}/issues/${target.num}/sub_issues`, query: { per_page: "100" } }).then(
                    (answer: GitHubResult) => {
                        if (live) {
                            const children: Child[] | null = readChildren(answer);
                            // An empty list says there are none only when GitHub counts none either.
                            showKids(
                                children === null
                                    ? { status: "failed", message: CHILD_REASONS[answer.ok ? "other" : answer.kind] }
                                    : children.length === 0 && !total
                                      ? NO_KIDS
                                      : { status: "done", children },
                            );
                        }
                    },
                    () => live && showKids({ status: "failed", message: CHILD_REASONS.network }),
                );
            },
            () => live && setLoad({ of: visit, load: { status: "failed", message: REASONS.network } }),
        );
        return () => {
            live = false;
        };
    }, [visit, gateway]);
    return {
        load: visit && heldLoad?.of === visit ? heldLoad.load : LOADING,
        kids: visit && heldKids?.of === visit ? heldKids.kids : NO_KIDS,
        relations: visit && heldRelations?.of === visit ? heldRelations.read : null,
    };
}

interface IssueSheetProps {
    shown: Shown;
    visit: Visit;
    reads: IssueReads;
    gateway: GitHubGateway;
    onClose: () => void;
    onBack: () => void;
    column: IssueColumn | null;
    width: number | undefined;
    onWidth: (value: number, final: boolean) => void;
    sprintData: IssueSprintData | null;
    tab: TabId;
    onTab: (tab: TabId) => void;
    history: IssueHistory;
    comments: IssueComments;
}

function IssueSheet({ shown, visit, reads, gateway, onClose, onBack, column, width, onWidth, sprintData: pageData, tab, onTab, history, comments }: IssueSheetProps): VNode {
    const { target } = shown;
    const sprintData: IssueSprintData | null = shown.data ?? pageData;
    const shell = useRepo();
    const current: Repo | null = shown.scope ?? shell;
    const { load, kids, relations } = reads;
    const [extraBands, setExtraBands] = useState<Map<string, string | null> | null>(null);
    // No band means the read of the values failed.
    const [extraParent, setExtraParent] = useState<{ id: string; band: string | null | undefined } | null>(null);
    const [savedBands, setSavedBands] = useState<Map<string, string>>(new Map());
    const [savingChildren, setSavingChildren] = useState(false);
    const [moveError, setMoveError] = useState<string | null>(null);
    const shownNow = useRef(shown);
    shownNow.current = shown;
    const panel = useRef<HTMLElement>(null);
    const content = useRef<HTMLDivElement>(null);
    const { slot, windowWidth } = useSlot(!column);
    // G6: never below the minimum, never above the room of the layout.
    const max: number = column ? column.max : windowWidth;
    const shownWidth: number = fitIssueWidth(width, max);
    // Column: the grid places the sheet. Overlay: it sits in the side sheet's box at wide widths and
    // at the window's edge below 760px, at the fitted width either way.
    const style: Record<string, string> | undefined = column
        ? undefined
        : slot
          ? { left: `${slot.left + slot.width - shownWidth}px`, top: `${slot.top}px`, width: `${shownWidth}px`, height: `${slot.height}px` }
          : { width: `${shownWidth}px` };
    useEffect(() => {
        setExtraBands(null);
        setExtraParent(null);
        setSavedBands(new Map());
        setMoveError(null);
        setSavingChildren(false);
    }, [visit]);
    const parent: LiveIssue | undefined = sprintData?.issues.find((i) => i.repo.toLowerCase() === target.repo.toLowerCase() && i.number === target.num);
    const parentId = parent?.id ?? (load.status === "done" ? load.read.id : null);
    const placed: boolean = parentId !== null && sprintData?.assigned.has(parentId) === true;
    useEffect(() => {
        if (visit.paused || !sprintData || !parentId || placed) return;
        if (!sprintData.sync.source) {
            setExtraParent({ id: parentId, band: sprintData.sync.assignments.get(parentId) ?? null });
            return;
        }
        let live = true;
        const issue: LiveIssue = { id: parentId, number: target.num, title: target.title, state: "OPEN", repo: target.repo, parentId: null, inQuery: true };
        void loadSprintValues(gateway, [issue], sprintData.sync.source).then((read) => {
            if (!live) return;
            if (!read.ok) {
                setExtraParent({ id: parentId, band: undefined });
                return;
            }
            const github = assignBands(read.issues, sprintData.sync.sprints, sprintData.sync.source);
            setExtraParent({ id: parentId, band: shownBands(github, sprintData.sync.sprints, sprintData.sync.assignments, true).get(parentId) ?? null });
        });
        return () => { live = false; };
    }, [visit, parentId, placed, sprintData?.sync, gateway]);
    const extraRead: boolean = parentId !== null && extraParent?.id === parentId;
    // A sprint saved on the page is newer than the sync and the read above (epic #373, G10).
    const parentMoved: string | null | undefined = parentId === null ? undefined : sprintData?.moved?.get(parentId);
    const parentBand: string | null | undefined = placed
        ? sprintData!.assigned.get(parentId!)
        : parentMoved !== undefined
          ? parentMoved
          : extraRead ? extraParent!.band : undefined;
    const parentSprint: Sprint | undefined = sprintData?.sync.sprints.find((s) => s.id === parentBand);
    const childId = (child: Child): string | null => child.id ?? sprintData?.issues.find((i) => i.repo.toLowerCase() === child.repo.toLowerCase() && i.number === child.num)?.id ?? null;
    // Children outside the backlog still have an iteration. Read those values by GitHub identity.
    useEffect(() => {
        if (kids.status !== "done" || !sprintData || !parentSprint) return;
        const unknown = kids.children.filter((c) => childId(c) !== null && !sprintData.assigned.has(childId(c)!));
        if (unknown.length === 0 || !sprintData.sync.source) {
            setExtraBands(new Map());
            return;
        }
        let live = true;
        setExtraBands(null);
        const issues: LiveIssue[] = unknown.map((c) => ({ id: childId(c)!, number: c.num, title: c.title, state: c.state, repo: c.repo, parentId: null, inQuery: true }));
        void loadSprintValues(gateway, issues, sprintData.sync.source).then((read) => {
            if (!live) return;
            if (!read.ok) { setExtraBands(null); return; }
            const github = assignBands(read.issues, sprintData.sync.sprints, sprintData.sync.source);
            setExtraBands(shownBands(github, sprintData.sync.sprints, sprintData.sync.assignments, true));
        });
        return () => { live = false; };
    }, [kids, sprintData?.sync, parentSprint?.id, gateway]);
    const childBand = (c: Child): string | null | undefined => {
        const id = childId(c);
        if (!id) return undefined;
        if (savedBands.has(id)) return savedBands.get(id)!;
        if (sprintData?.assigned.has(id)) return sprintData.assigned.get(id)!;
        if (sprintData?.moved?.has(id)) return sprintData.moved.get(id)!;
        if (extraBands?.has(id)) return extraBands.get(id)!;
        return extraBands && !sprintData?.sync.source ? sprintData?.sync.assignments.get(id) ?? null : undefined;
    };
    const mismatched: Child[] = kids.status === "done" && parentSprint && extraBands !== null
        ? kids.children.filter((c) => childBand(c) !== undefined && childBand(c) !== parentSprint.id) : [];
    const canAddAll = sprintData?.mayEdit === true && parentSprint !== undefined && kids.status === "done"
        && kids.children.every((c) => childBand(c) !== undefined) && mismatched.length > 0;
    const addAll = async (): Promise<void> => {
        if (!canAddAll || !parentSprint || !sprintData || savingChildren) return;
        setSavingChildren(true);
        setMoveError(null);
        const at = shown;
        const limiter: Limiter = createLimiter(SAVE_LIMIT);
        const giving = mismatched.map((c) => sprintData.onGiving?.(childId(c)!, parentSprint.id));
        const results = await Promise.all(mismatched.map((c, at) => limiter.run(async () => {
            const id = childId(c)!;
            const [owner, name] = target.repo.split("/");
            const undo = await giving[at];
            const result = await saveMove(gateway, { owner: owner!, name: name!, url: `https://github.com/${target.repo}` }, id, parentSprint.id);
            if (!result.ok) {
                undo?.();
            }
            return { id, result };
        })));
        const succeeded = new Map(savedBands);
        const failures = new Set<string>();
        for (const { id, result } of results) {
            if (result.ok) {
                succeeded.set(id, parentSprint.id);
                sprintData.onMoved(id, parentSprint.id, result.github);
            } else failures.add(MOVE_CAUSE_TEXT[result.cause]);
        }
        if (shownNow.current === at) {
            setSavedBands(succeeded);
            setMoveError(failures.size ? [...failures].join(" ") : null);
            setSavingChildren(false);
        }
    };
    // The comments are read once the tab is open and this issue's own read succeeded (epic #438, D3).
    const issueId: string | null | undefined = load.status === "done" ? load.read.id : undefined;
    useEffect(() => {
        if (tab === "comments" && issueId !== undefined) {
            comments.open(issueId);
        }
    }, [comments.visit, tab, issueId]);
    // A move or Back starts the new issue from the top (epic #296, G10). A layout change keeps the
    // shown issue, so it keeps the scroll.
    useLayoutEffect(() => {
        if (content.current) {
            content.current.scrollTop = 0;
        }
    }, [shown]);
    // G8: the clicked child link leaves the page when the issue is swapped, so focus goes to the sheet
    // each time the shown issue changes.
    useEffect(() => {
        panel.current?.focus();
    }, [shown]);
    useEffect(() => {
        const onKey = (e: KeyboardEvent): void => {
            if (e.key === "Escape" && !e.defaultPrevented) {
                onClose();
            }
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [onClose]);
    // The header shows the reference the way every list does: the number, the title and, for another
    // repository, its muted name. The link's name keeps the full reference. It opens the issue on GitHub.
    const head: RefParts = refParts(target.repo, target.num, current);
    // A title already read stays while the issue is read again for another person.
    const title: string = load.status === "done" ? load.read.title : (shown.read?.title ?? target.title);
    const listed: number | null = kids.status === "done" ? kids.children.length : kids.status === "none" ? 0 : null;
    const subTotal: number | undefined = load.status === "done" ? subIssueCount(load.subIssues, listed) : undefined;
    const above: ParentState = parentState(relations, load.status === "done" && load.read.parentNamed);
    const aboveReason: string = above.status === "failed" ? (above.kind === "other" ? "GitHub did not return it." : REASONS[above.kind]) : "";
    const blocked: BlockedByFact = blockedByFact(relations);
    const blockedReason: string = blocked.status === "failed" ? CHILD_REASONS[blocked.kind] : "";
    const sprint: SprintAnswer = sprintAnswer({
        sprints: sprintData?.sync.sprints,
        band: parentBand,
        own: !current || target.repo.toLowerCase() === `${current.owner}/${current.name}`.toLowerCase(),
        pending: parentId === null ? load.status === "loading" : !!sprintData && !placed && parentMoved === undefined && !extraRead,
    });
    const dependencies = relations?.status === "done" ? relations.dependencies : undefined;
    const counts: Partial<Record<TabId, TabCount>> = {
        subissues: subTotal === undefined ? undefined : { count: subTotal },
        planning: planningTabCount(dependencies && { blockedBy: dependencies.blockedByTotal, blocking: dependencies.blockingTotal, openBlockers: dependencies.openBlockers }),
    };
    const commentTotal: number | undefined = load.status === "done" ? commentCount(load.read.comments, comments.read) : undefined;
    if (commentTotal !== undefined) {
        counts.comments = { count: commentTotal };
    }
    const progress: SubIssueProgress | null = load.status === "done" && kids.status === "done" ? subIssueProgress(kids.children.map((c) => c.state), load.subIssues) : null;
    const unknownDependencies: string = blocked.status === "failed" ? `The dependencies could not be loaded. ${blockedReason}` : "Loading the dependencies.";
    const self: ShownNode = {
        repo: target.repo,
        num: target.num,
        title,
        ...(load.status === "done" ? { kind: load.read.kind, state: { open: load.read.state !== "closed", text: stateText(load.read.state, load.read.reason) } } : {}),
    };
    const github: VNode = (
        <p class="rd-issue-sheet__github rd-text-small">
            <a href={target.href} target="_blank" rel="noopener noreferrer">
                Open on GitHub
            </a>
        </p>
    );
    return (
        <aside
            class={`rd-issue-sheet${column ? " rd-issue-sheet--column" : slot ? " rd-issue-sheet--slotted" : ""}`}
            aria-label="Issue"
            tabIndex={-1}
            ref={panel}
            style={style}
        >
            <div class="rd-issue-sheet__handle">
                    <Divider
                        width={shownWidth}
                        min={MIN_ISSUE_WIDTH}
                        max={Math.max(MIN_ISSUE_WIDTH, max)}
                        side="right"
                        defaultWidth={DEFAULT_ISSUE_WIDTH}
                        label="Resize issue"
                        onChange={onWidth}
                    />
            </div>
            <header class="rd-issue-sheet__head">
                <h2 class="rd-issue-sheet__heading">
                    <ExternalLink class="rd-ref rd-issue-sheet__link" href={target.href} label={`${head.fullRef} ${title}`}>
                        {load.status === "done" && <span class="rd-ref__icon" data-kind={load.read.kind ?? "unknown"} role="img" aria-label={load.read.kind ?? "Issue"}><WorkItemIcon kind={load.read.kind} /></span>}
                        <span class="rd-ref__num rd-issue-sheet__num">{head.num}</span>
                        <span class="rd-ref__title rd-issue-sheet__title" title={title}>{title}</span>
                        <RefRepo parts={head} repo={target.repo} />
                    </ExternalLink>
                </h2>
                <button type="button" class="rd-btn rd-btn--sm rd-btn--ghost rd-issue-sheet__close" aria-label="Close issue" onClick={onClose}>
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                        <path d="M4 4l8 8M12 4l-8 8" />
                    </svg>
                </button>
            </header>
            {shown.trail.length > 0 && <IssueTrail from={shown.trail[shown.trail.length - 1]!} onBack={onBack} />}
            {load.status === "done" && (
                <div class="rd-issue-sheet__meta">
                    <StateBadge state={load.read.state} reason={load.read.reason} openBlockers={dependencies?.openBlockers ?? 0} onBlocked={() => onTab("planning")} />
                    <NexusLabels labels={load.read.nexus} />
                    <ParentLine state={above} reason={aboveReason} />
                </div>
            )}
            {/* With no issue read there is no strip, but a parent that was read stays (epic #296, G9). */}
            {load.status === "failed" && above.status === "link" && (
                <div class="rd-issue-sheet__meta">
                    <ParentLine state={above} reason={aboveReason} />
                </div>
            )}
            {load.status === "done" && <IssueTabs selected={tab} counts={counts} onSelect={onTab} />}
            <div class="rd-issue-sheet__content" ref={content}>
                {load.status === "loading" && (
                    <p class="rd-issue-sheet__status rd-text-small" role="status">
                        Loading the issue.
                    </p>
                )}
                {load.status === "failed" && (
                    <p class="rd-issue-sheet__status" role="alert">
                        This issue could not be loaded. {load.message}
                    </p>
                )}
                {load.status !== "done" && github}
                {/* With no issue read there are no tabs, but blockers that were read stay (epic #296, G9). */}
                {load.status === "failed" && dependencies && (
                    <>
                        <dl class="rd-issue-facts">
                            <div class="rd-issue-facts__row">
                                <dt>Blocked by</dt>
                                <dd>
                                    <BlockedByValue fact={blocked} reason={blockedReason} />
                                </dd>
                            </div>
                        </dl>
                        <IssueDeps dependencies={dependencies} unknown={unknownDependencies} shown={self} />
                    </>
                )}
                {load.status === "done" && (
                    <>
                        <IssueTabPanel id="overview" selected={tab}>
                            {load.read.html.trim() === "" ? <p class="rd-issue-sheet__status rd-text-small">No description provided.</p> : <Body html={load.read.html} />}
                            {github}
                        </IssueTabPanel>
                        <IssueTabPanel id="subissues" selected={tab}>
                            {kids.status === "loading" && (
                                <p class="rd-issue-sheet__status rd-text-small" role="status">
                                    Loading the sub-issues.
                                </p>
                            )}
                            {kids.status === "failed" && (
                                <p class="rd-issue-sheet__status" role="alert">
                                    The child issues could not be loaded. {kids.message}
                                </p>
                            )}
                            {kids.status === "none" && <p class="rd-issue-sheet__empty">This issue has no sub-issues.</p>}
                            {kids.status === "done" && progress && (
                                <section class="rd-issue-sheet__subissues" aria-labelledby="rd-issue-sheet-subissues-heading">
                                    <div class="rd-issue-sheet__subissues-head">
                                        <h3 id="rd-issue-sheet-subissues-heading" class="rd-issue-sheet__subissues-heading">Sub-issues</h3>
                                        {progress.unlisted === 0 && <span class="rd-issue-sheet__subissues-progress">{progress.done} of {progress.total} done</span>}
                                        {canAddAll && <button type="button" class="rd-btn rd-btn--sm" disabled={savingChildren} onClick={() => void addAll()}>Add all to {parentSprint!.name}</button>}
                                    </div>
                                    {moveError && <p role="alert">Some sub-issues could not be added. {moveError}</p>}
                                    <ul class="rd-issue-sheet__children" aria-label="Child issues">
                                        {kids.children.map((c: Child) => {
                                            const parts: RefParts = refParts(c.repo, c.num, current);
                                            return (
                                                <li key={`${c.repo}#${c.num}`}>
                                                    <IssueLink class="rd-ref" href={c.href} repo={c.repo} num={c.num} title={c.title} label={parts.repoLabel === null ? undefined : `${parts.fullRef} ${c.title}`}>
                                                        <span class="rd-ref__icon" data-kind={c.kind ?? "unknown"} role="img" aria-label={c.kind ?? "Issue"}><WorkItemIcon kind={c.kind} /></span>
                                                        <span class="rd-ref__num">{parts.num}</span>
                                                        <span class="rd-ref__title">{c.title}</span>
                                                        <RefRepo parts={parts} repo={c.repo} />
                                                    </IssueLink>
                                                    <span class={`rd-pill ${c.state === "closed" ? "rd-pill--done" : "rd-pill--success"}`}>{c.state === "closed" ? "Closed" : "Open"}</span>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                    {progress.unlisted > 0 && <p class="rd-issue-sheet__status rd-text-small">{progress.unlisted} more not shown.</p>}
                                </section>
                            )}
                        </IssueTabPanel>
                        <IssueTabPanel id="planning" selected={tab}>
                            <IssueFacts
                                parent={above}
                                parentReason={aboveReason}
                                sprint={sprint}
                                author={load.read.author}
                                assignees={load.read.assignees}
                            />
                            <IssueDeps dependencies={dependencies} unknown={unknownDependencies} announce={blocked.status === "failed" ? "alert" : "status"} shown={self} />
                        </IssueTabPanel>
                        <IssueTabPanel id="history" selected={tab}>
                            {tab === "history" && <HistoryPanel
                                    view={history.view}
                                    closedOn={load.read.state !== "closed" ? null : load.read.closedAt === null ? "" : localToday(new Date(load.read.closedAt))}
                                    placement={{ answer: sprint, band: parentBand, sprints: sprintData?.sync.sprints }}
                                    epic={load.read.kind === "epic"}
                                    onRetry={history.retry}
                                />}
                        </IssueTabPanel>
                        <IssueTabPanel id="comments" selected={tab}>
                            {tab === "comments" && <CommentsPanel read={comments.read} refresh={comments.refresh} onRetry={comments.retry} onRefresh={comments.reread} />}
                        </IssueTabPanel>
                    </>
                )}
            </div>
        </aside>
    );
}

// Holds the one open issue sheet and gives issue references the way to open it. With no gateway the
// page cannot read GitHub, so references stay plain links.
export function IssueSheetProvider({
    children,
    width,
    onWidth,
    person,
    watchPerson,
    recheckPerson,
}: {
    children: ComponentChildren;
    // The lead's chosen width and where a change goes to be remembered. The final flag marks the end of a drag.
    width?: number;
    onWidth?: (value: number, final: boolean) => void;
    // Who is signed in. What one person read of an issue's history or comments never shows to another.
    person?: string;
    // Answers whether the signed-in person has stayed the same since it was called.
    watchPerson?: () => () => boolean;
    // Runs a sign-in check that starts after the call. Resolves when its result is applied.
    recheckPerson?: () => Promise<void>;
}): VNode {
    const gateway: GitHubGateway | undefined = useGateway();
    const [shown, setShown] = useState<Shown | null>(null);
    const [sprintData, setSprintData] = useState<IssueSprintData | null>(null);
    // Held with the open sheet, not inside it, so a change of layout cannot lose it (epic #296).
    const [tab, setTab] = useState<TabId>("overview");
    const shownRef = useRef<Shown | null>(null);
    shownRef.current = shown;
    // A change of person that an answer showed: how many there were, and the issue that waits for a
    // sign-in check. Closing or opening another issue ends the wait (epic #438, D13).
    const [change, setChange] = useState<{ count: number; waiting: Shown | null }>({ count: 0, waiting: null });
    const paused: boolean = shown !== null && change.waiting === shown;
    const held = useRef<Visit | null>(null);
    const was: Visit | null = held.current;
    if (!shown) {
        held.current = null;
    } else if (!was || was.shown !== shown || was.paused !== paused || (!paused && (was.person !== person || was.changes !== change.count))) {
        held.current = { shown, target: shown.target, person, changes: change.count, paused };
    }
    const visit: Visit | null = held.current;
    const personChanged = (): void => {
        const waiting: Shown | null = shownRef.current;
        setChange((now) => ({ count: now.count + 1, waiting }));
        void (recheckPerson?.() ?? Promise.resolve()).finally(() => setChange((now) => (now.waiting === waiting ? { ...now, waiting: null } : now)));
    };
    // Held here for the same reason as the tab (epic #364, D5).
    const reads: IssueReads = useIssueReads(gateway, visit);
    const history: IssueHistory = useIssueHistory(gateway, paused ? null : visit, person, tab === "history");
    // And here, so a change of layout or page neither stops a read nor repeats it (epic #438, D3).
    const comments: IssueComments = useIssueComments(gateway, visit, person, personChanged, watchPerson);
    // Opening the tab again continues a failed read (D12). A change of layout is no opening.
    const selectTab = (next: TabId): void => {
        if (next === "comments" && tab !== "comments") {
            comments.retry();
        }
        setTab(next);
    };
    const api = useMemo<IssueSheetApi | undefined>(
        () =>
            gateway
                ? {
                      open: (target: SheetTarget, opener: HTMLElement, scope?: Repo, data?: IssueSprintData) => {
                          const fromInside: boolean = opener.closest(".rd-issue-sheet") !== null;
                          setTab("overview");
                          setShown((prev: Shown | null) => ({
                              target,
                              opener: keepOpener(prev?.opener, opener, fromInside),
                              scope: scope ?? (fromInside ? prev?.scope : undefined),
                              data: scope ? data : fromInside ? prev?.data : undefined,
                              trail: prev ? pushTrail(prev.trail, { target: { ...prev.target, title: prev.read?.title ?? prev.target.title }, kind: prev.read?.kind }, fromInside) : [],
                          }));
                      },
                  }
                : undefined,
        [gateway],
    );
    const close = useMemo(
        () => (): void => {
            const opener: HTMLElement | undefined = shownRef.current?.opener;
            setShown(null);
            if (opener?.isConnected) {
                opener.focus();
            }
        },
        [],
    );
    const back = useMemo(
        () => (): void => {
            setTab("overview");
            setShown((prev: Shown | null) => {
                const step = prev && popTrail(prev.trail);
                return step ? { target: step.entry.target, opener: prev.opener, trail: step.rest, scope: prev.scope, data: prev.data } : prev;
            });
        },
        [],
    );
    const [hosted, setHosted] = useState<boolean>(false);
    const open: boolean = shown !== null && gateway !== undefined;
    const onWidthRef = useRef(onWidth);
    onWidthRef.current = onWidth;
    const sheet = (column: IssueColumn | null): VNode | null =>
        shown && visit && gateway ? (
            <WithRepo repo={shown.scope}>
                <IssueSheet shown={shown} visit={visit} reads={reads} gateway={gateway} onClose={close} onBack={back} column={column} width={width} sprintData={sprintData} tab={tab} onTab={selectTab} history={history} comments={comments} onWidth={(v: number, final: boolean) => onWidthRef.current?.(v, final)} />
            </WithRepo>
        ) : null;
    const layout: IssueLayout = { open, width, sheet, host: setHosted, sprintData: setSprintData };
    // D3, D5: the Grooming page places the sheet in its own grid, in both layouts, at one stable
    // place, so a change of layout moves no node: the sheet keeps its issue, body and scroll.
    return (
        <IssueSheetContext.Provider value={api}>
            <IssueLayoutContext.Provider value={layout}>
                {children}
                {!hosted && sheet(null)}
            </IssueLayoutContext.Provider>
        </IssueSheetContext.Provider>
    );
}
