import { createContext } from "preact";
import type { ComponentChildren, VNode } from "preact";
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import type { GitHubFailureKind, GitHubResult } from "@raiden/shared";
import { cleanBody } from "./cleanbody.ts";
import { useGateway, type GitHubGateway } from "./gateway.ts";
import { useRepo } from "./repo.tsx";
import { Divider } from "./grooming.tsx";

// The issue the sheet is opened for: its repository ("owner/name"), its number, the title Raiden
// already shows and the address of its GitHub page (story #220, D1, D3).
export interface SheetTarget {
    repo: string;
    num: number;
    title: string;
    href: string;
}

export interface IssueSheetApi {
    open(target: SheetTarget, opener: HTMLElement): void;
}

const IssueSheetContext = createContext<IssueSheetApi | undefined>(undefined);

// Set when the page can read GitHub. Without it an issue reference is only a link.
export function useIssueSheet(): IssueSheetApi | undefined {
    return useContext(IssueSheetContext);
}

// The Issue View sheet's width (epic #229). One width, the lead's choice, serves both layouts. The
// shown width is that choice fitted to the room the layout has.
export const MIN_ISSUE_WIDTH: number = 360;
export const DEFAULT_ISSUE_WIDTH: number = 520;
// The room the bands keep as a column layout, and the Unplanned side sheet's divider beside them.
export const BAND_ROOM_MIN: number = 1200;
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

// What the Grooming page tells the sheet: the room of a column layout and the grid track that holds it.
export interface IssueColumn {
    max: number;
    track: HTMLElement | null;
}

interface IssueLayout {
    open: boolean;
    width: number | undefined;
    setColumn(column: IssueColumn | null): void;
}

const IssueLayoutContext = createContext<IssueLayout | undefined>(undefined);

// Read by the Grooming page: whether a sheet is open, the lead's width, and the way to report a
// column layout. Outside a provider there is no sheet.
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
    title: string;
    state: string;
    reason: string | null;
    html: string;
}

function readIssue(result: GitHubResult): IssueRead | null {
    if (!result.ok || typeof result.body !== "object" || result.body === null) {
        return null;
    }
    const b = result.body as { title?: unknown; state?: unknown; state_reason?: unknown; body_html?: unknown };
    if (typeof b.title !== "string" || typeof b.state !== "string") {
        return null;
    }
    return {
        title: b.title,
        state: b.state,
        reason: typeof b.state_reason === "string" ? b.state_reason : null,
        html: typeof b.body_html === "string" ? b.body_html : "",
    };
}

function stateText(read: IssueRead): string {
    if (read.state !== "closed") {
        return "Open";
    }
    return read.reason === "not_planned" ? "Closed as not planned" : read.reason === "duplicate" ? "Closed as duplicate" : "Closed";
}

type Load = { status: "loading" } | { status: "failed"; message: string } | { status: "done"; read: IssueRead };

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

function measureTrack(track: HTMLElement | null): Slot | null {
    if (!track) {
        return null;
    }
    const r: DOMRect = track.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
}

// Where the sheet sits: the grid track in column layout, the Unplanned side sheet's box in overlay
// layout at wide widths. Followed on window resize, on the side sheet's resize and on the track's.
function useSlot(track: HTMLElement | null): { slot: Slot | null; windowWidth: number } {
    const [state, setState] = useState<{ slot: Slot | null; windowWidth: number }>(() => ({
        slot: track ? measureTrack(track) : measureSlot(),
        windowWidth: window.innerWidth,
    }));
    useLayoutEffect(() => {
        const update = (): void => setState({ slot: track ? measureTrack(track) : measureSlot(), windowWidth: window.innerWidth });
        update();
        window.addEventListener("resize", update);
        const watched: HTMLElement | null = track ?? document.querySelector<HTMLElement>(".rd-sheet");
        const observer: ResizeObserver | null = watched && typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
        if (watched) {
            observer?.observe(watched);
        }
        return () => {
            window.removeEventListener("resize", update);
            observer?.disconnect();
        };
    }, [track]);
    return state;
}

// The read-only issue sheet (story #220, D5): a non-modal panel on the right over Grooming. It
// shows the number and title at once, reads the issue fresh each time it opens, and applies only
// the answer for the issue shown now (G12).
interface IssueSheetProps {
    shown: Shown;
    gateway: GitHubGateway;
    onClose: () => void;
    column: IssueColumn | null;
    width: number | undefined;
    onWidth: (value: number, final: boolean) => void;
}

function IssueSheet({ shown, gateway, onClose, column, width, onWidth }: IssueSheetProps): VNode {
    const { target } = shown;
    const current = useRepo();
    const [load, setLoad] = useState<Load>({ status: "loading" });
    const panel = useRef<HTMLElement>(null);
    const { slot, windowWidth } = useSlot(column?.track ?? null);
    // G6: never below the minimum, never above the room of the layout.
    const max: number = column ? column.max : windowWidth;
    const shownWidth: number = fitIssueWidth(width, max);
    const covers: boolean = windowWidth < WIDE_MIN;
    const style: Record<string, string> | undefined = column
        ? slot
            ? { left: `${slot.left}px`, top: `${slot.top}px`, width: `${slot.width}px`, height: `${slot.height}px` }
            : { width: `${shownWidth}px` }
        : covers
          ? undefined
          : slot
            ? { left: `${slot.left + slot.width - shownWidth}px`, top: `${slot.top}px`, width: `${shownWidth}px`, height: `${slot.height}px` }
            : { width: `${shownWidth}px` };
    useEffect(() => {
        let live: boolean = true;
        setLoad({ status: "loading" });
        if (!REPO_NAME.test(target.repo)) {
            setLoad({ status: "failed", message: REASONS.other });
            return;
        }
        gateway.request({ path: `/repos/${target.repo}/issues/${target.num}`, accept: "html" }).then(
            (result: GitHubResult) => {
                if (!live) {
                    return;
                }
                const read: IssueRead | null = readIssue(result);
                setLoad(read ? { status: "done", read } : { status: "failed", message: result.ok ? REASONS.other : REASONS[result.kind] });
            },
            () => live && setLoad({ status: "failed", message: REASONS.network }),
        );
        return () => {
            live = false;
        };
    }, [shown, gateway]);
    useEffect(() => {
        panel.current?.focus();
    }, []);
    useEffect(() => {
        const onKey = (e: KeyboardEvent): void => {
            if (e.key === "Escape" && !e.defaultPrevented) {
                onClose();
            }
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [onClose]);
    const sameRepo: boolean = current !== null && target.repo.toLowerCase() === `${current.owner}/${current.name}`.toLowerCase();
    const ref: string = sameRepo ? `#${target.num}` : `${target.repo}#${target.num}`;
    const title: string = load.status === "done" ? load.read.title : target.title;
    return (
        <aside
            class={`rd-issue-sheet${column ? " rd-issue-sheet--column" : slot ? " rd-issue-sheet--slotted" : ""}`}
            aria-label="Issue"
            tabIndex={-1}
            ref={panel}
            style={style}
        >
            {!covers && (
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
            )}
            <header class="rd-issue-sheet__head">
                <span class="rd-issue-sheet__num rd-text-small">{ref}</span>
                <h2 class="rd-issue-sheet__title">{title}</h2>
                {load.status === "done" && <span class="rd-pill rd-issue-sheet__state">{stateText(load.read)}</span>}
                <button type="button" class="rd-btn rd-btn--sm rd-issue-sheet__close" aria-label="Close issue" onClick={onClose}>
                    Close
                </button>
            </header>
            <div class="rd-issue-sheet__content">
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
                {load.status === "done" && (load.read.html.trim() === "" ? <p class="rd-issue-sheet__status rd-text-small">No description provided.</p> : <Body html={load.read.html} />)}
                <p class="rd-issue-sheet__github rd-text-small">
                    <a href={target.href} target="_blank" rel="noopener noreferrer">
                        Open on GitHub
                    </a>
                </p>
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
}: {
    children: ComponentChildren;
    // The lead's chosen width and where a change goes to be remembered. The final flag marks the end of a drag.
    width?: number;
    onWidth?: (value: number, final: boolean) => void;
}): VNode {
    const gateway: GitHubGateway | undefined = useGateway();
    const [shown, setShown] = useState<Shown | null>(null);
    const api = useMemo<IssueSheetApi | undefined>(
        () => (gateway ? { open: (target: SheetTarget, opener: HTMLElement) => setShown({ target, opener }) } : undefined),
        [gateway],
    );
    const shownRef = useRef<Shown | null>(null);
    shownRef.current = shown;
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
    const [column, setColumn] = useState<IssueColumn | null>(null);
    const open: boolean = shown !== null && gateway !== undefined;
    const layout = useMemo<IssueLayout>(() => ({ open, width, setColumn }), [open, width]);
    // One sheet element serves both layouts (D5): only its class and box change, so it keeps its
    // issue, its loaded body and its scroll when the window crosses the cut-off.
    return (
        <IssueSheetContext.Provider value={api}>
            <IssueLayoutContext.Provider value={layout}>
                {children}
                {shown && gateway && <IssueSheet shown={shown} gateway={gateway} onClose={close} column={column} width={width} onWidth={(v: number, final: boolean) => onWidth?.(v, final)} />}
            </IssueLayoutContext.Provider>
        </IssueSheetContext.Provider>
    );
}
