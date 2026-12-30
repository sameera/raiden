import { Fragment, type VNode } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { ClosedMark, WorkItemIcon, workItemKind } from "./workitemicon.tsx";
import { IssueLink, RefRepo, refParts, repoPage, type RefParts } from "./links.tsx";
import type { GitHubGateway } from "./gateway.ts";
import type { Repo } from "./repo.tsx";
import type { SyncSource } from "./groomingsync.ts";
import { loadProjectBacklog } from "./projectbacklog.ts";
import { loadBacklog, type BacklogCause, type BacklogLoad, type LiveIssue } from "./backlogload.ts";
import type { ListGroup, ListItem } from "./backloglist.ts";
import { MOVE_MARKER } from "./moves.ts";
import type { PreferenceStore } from "./mount.tsx";
import type { SavedCopyStore } from "./savedcopy.ts";
import { sameHint, type BacklogHint } from "./syncmemory.ts";
import { Tooltip } from "./tooltip.tsx";
import { logTiming } from "./timing.ts";

// What a page needs to read the live backlog: the gateway and the signed-in person (D1, G12).
export interface LiveSource {
    gateway: GitHubGateway;
    login: string;
    // The host's preference store. It holds the last sync's answer, so the backlog read can start
    // before the sync answers.
    prefs?: PreferenceStore;
    // The host's saved Grooming copy. Without it the page keeps its last load in page memory only.
    saved?: SavedCopyStore;
    // Watches the signed-in person from now on; the answer turns false once they sign out or
    // change (epic #373, G16).
    watchPerson?: () => () => boolean;
}

// null while the load runs. A failure may be the backlog's or the Grooming sync's (D5).
export type LoadCause = BacklogCause | "cannot-read-project" | "backend-unavailable";
export type LoadState = { ok: true; issues: LiveIssue[]; hidden: number; unreadable?: number } | { ok: false; cause: LoadCause } | null;

// What the Grooming sync decided for the backlog: the project to read (epic #206, D1, D2), and the
// sync source, whose sprint values the project read may carry. A null sync is still loading; a
// failed one has no backlog to load.
export type BacklogSync = { ok: true; backlogProject: string | null; source: SyncSource | null } | { ok: false } | null;

// Runs a backlog load for the current repository and person, once the sync has answered. A sync
// that names a project leads to the project read; one that names none leads to the repository
// read; a failed sync starts no read. A new load starts when the repository, the person, the sync
// answer or the attempt changes. Each answer is stored with what it was read for, and an answer
// stored for anything else reads as loading. So no render, not even the first one after a change,
// shows an answer for an earlier repository or person (G12).
// With a hint that names no project (what the last sync named), the repository read starts at once,
// while the sync still runs. A hint that names a project starts nothing: only the server's answer
// lets the browser read a project (story #293, D4). The early result is held back. When the sync names the same project and source, the held read is used.
// Otherwise it is dropped and the read starts from the answer. A failed sync starts no read, and
// the held one is never shown.
export function useBacklogLoad(
    source: LiveSource,
    repo: Repo | null,
    attempt: number,
    sync: BacklogSync,
    hint: BacklogHint | null = null,
): BacklogLoad | null {
    const key: string = JSON.stringify([source.login, repo?.owner, repo?.name, repo?.url, attempt]);
    const [state, setState] = useState<{ key: string; sync: BacklogSync; load: BacklogLoad } | null>(null);
    const early = useRef<{ key: string; hint: BacklogHint; read: Promise<BacklogLoad> } | null>(null);
    // A hint that arrives after the sync answered starts nothing, so it must not restart the read.
    // Story #293, D4, G12: the browser reads a GitHub project only when the server names one, so a
    // remembered project starts nothing early: a repository switched to a Raiden Project since the
    // answer was remembered must see no project read.
    const waiting: BacklogHint | null = sync === null && hint !== null && hint.backlogProject === null ? hint : null;
    useEffect(() => {
        if (!repo) {
            return;
        }
        if (sync === null) {
            const held = early.current;
            if (waiting !== null && (held === null || held.key !== key || !sameHint(held.hint, waiting))) {
                early.current = { key, hint: waiting, read: readBacklog(source.gateway, repo, waiting.backlogProject, waiting.source) };
                logTiming("backlog early", { early: "started" });
            }
            return;
        }
        const held = early.current !== null && early.current.key === key ? early.current : null;
        early.current = null;
        if (!sync.ok) {
            if (held !== null) {
                logTiming("backlog early", { early: "discarded", why: "sync failed" });
            }
            return;
        }
        const used: boolean = held !== null && sameHint(held.hint, sync);
        if (held !== null) {
            logTiming("backlog early", used ? { early: "used" } : { early: "discarded", why: "sync differs" });
        }
        let live = true;
        const read: Promise<BacklogLoad> = held !== null && used ? held.read : readBacklog(source.gateway, repo, sync.backlogProject, sync.source);
        void read.then((result: BacklogLoad) => {
            if (live) {
                setState({ key, sync, load: result });
            }
        });
        return () => {
            live = false;
        };
    }, [source.gateway, key, sync, waiting]);
    return state !== null && state.key === key && state.sync === sync ? state.load : null;
}

// The project read when a project is named, else the repository read.
function readBacklog(gateway: GitHubGateway, repo: Repo, project: string | null, source: SyncSource | null): Promise<BacklogLoad> {
    return project !== null ? loadProjectBacklog(gateway, project, source) : loadBacklog(gateway, repo);
}

export const MESSAGES: Record<LoadCause, string> = {
    "signed-out": "You are signed out of GitHub. Sign in to see the backlog.",
    "cannot-read": "Raiden's GitHub App cannot read this repository's issues.",
    "rate-limit": "GitHub's rate limit was reached. Wait a few minutes, then try again.",
    "cannot-read-project": "You cannot read the GitHub project that supplies this repository's sprints. Ask its owner for access.",
    "backend-unavailable": "Raiden's backend is not available, so sprints and milestones could not load.",
    other: "The backlog could not load.",
};

// The address of an issue's page on the current repository's GitHub server (D3).
function issueHref(repoUrl: string | undefined, issue: LiveIssue): string | null {
    if (!repoUrl || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(issue.repo)) {
        return null;
    }
    let origin: string;
    try {
        origin = new URL(repoUrl).origin;
    } catch {
        return null;
    }
    return repoPage(`${origin}/${issue.repo}`, `issues/${issue.number}`);
}

// An issue's number and title, linked to its page. An issue in another repository shows a short
// marked number and names its repository after the title; its label keeps the full reference (D3).
export function LiveRef({ issue, current, separateIcon = false, note, closed = false }: { issue: LiveIssue; current: Repo | null; separateIcon?: boolean; note?: string; closed?: boolean }): VNode {
    const parts: RefParts = refParts(issue.repo, issue.number, current);
    const ref: string = parts.fullRef;
    const labels = issue.labels ?? [];
    const kind = workItemKind(issue.issueType ?? null, labels);
    const referenceClass = kind === "epic" && labels.some((label) => label.toLowerCase() === "needs-refinement")
        ? "rd-ref needs-refinement"
        : "rd-ref";
    const icon = <span class={closed ? "rd-ref__icon is-closed" : "rd-ref__icon"} data-kind={kind ?? "unknown"} role="img" aria-label={kind ?? "Issue"}><WorkItemIcon kind={kind} /></span>;
    // A label replaces the link's content, so it says "closed" itself.
    const label: string | undefined = separateIcon || parts.repoLabel !== null ? `${ref} ${issue.title}${closed ? ", closed" : ""}` : undefined;
    const body: VNode = (
        <>
            {!separateIcon && icon}
            {closed && <ClosedMark />}
            <span class="rd-ref__num">{parts.num}</span>
            <span class="rd-ref__title">{issue.title}</span>
            <RefRepo parts={parts} repo={issue.repo} />
        </>
    );
    const href: string | null = issueHref(current?.url, issue);
    const reference = href === null ? (
        <span class={referenceClass}>{body}</span>
    ) : (
        <IssueLink class={referenceClass} href={href} repo={issue.repo} num={issue.number} title={issue.title} label={label} note={note}>
            {body}
        </IssueLink>
    );
    return separateIcon ? (
        <>
            {href === null ? icon : (
                <IssueLink class="rd-lb-icon-link" href={href} repo={issue.repo} num={issue.number} title={issue.title} label={`Open ${ref} ${issue.title}`}>
                    {icon}
                </IssueLink>
            )}
            {reference}
        </>
    ) : reference;
}

// One ancestor on a header row. A parent the query did not return is muted and carries a text
// label for screen readers, so color is not the only signal (D6, G8). An ancestor that sits in
// another band is muted at its normal weight and names that band the same way (epic #143, D10, D11).
function Crumb({ issue, current }: { issue: LiveIssue; current: Repo | null }): VNode {
    const outside: boolean = !issue.inQuery && !issue.elsewhere;
    const detached: boolean = issue.elsewhere === true;
    const label: string | null = outside
        ? issue.hidden
            ? "Not in the backlog query"
            : `Not in the backlog query, ${issue.state.toLowerCase()}`
        : detached && issue.elsewhereBand !== undefined
          ? `In ${issue.elsewhereBand}`
          : null;
    return (
        <span
            class={`rd-lb-crumb${outside ? " is-outside" : ""}${detached ? " is-detached" : ""}${issue.hidden ? " is-hidden" : ""}`}
            data-num={issue.hidden ? "" : issue.number}
            title={label ?? undefined}
        >
            {issue.hidden ? <span class="rd-ref rd-lb-hidden">Parent not visible</span> : <LiveRef issue={issue} current={current} separateIcon />}
            {label !== null && <span class="rd-lb-outside">{` (${label})`}</span>}
        </span>
    );
}

// Measure the full trail before letting its last title shrink.
function fitHeaderTrail(trail: HTMLDivElement): void {
    trail.classList.remove("is-compact");
    trail.classList.add("is-measuring");
    const compact = trail.scrollWidth > trail.clientWidth;
    trail.classList.remove("is-measuring");
    trail.classList.toggle("is-compact", compact);
}

function HeaderTrail({ chain, current }: { chain: LiveIssue[]; current: Repo | null }): VNode {
    const ref = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => {
        if (ref.current) fitHeaderTrail(ref.current);
    });
    useEffect(() => {
        const trail = ref.current;
        if (!trail) return;
        const measure = () => fitHeaderTrail(trail);
        const observer = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
        observer?.observe(trail);
        document.fonts?.addEventListener("loadingdone", measure);
        return () => {
            observer?.disconnect();
            document.fonts?.removeEventListener("loadingdone", measure);
        };
    }, []);
    return (
        <div class="rd-lb-trail" ref={ref}>
            {chain.map((issue, i) => (
                <span class="rd-lb-step" key={issue.id}>
                    {i > 0 && (
                        <span class="rd-lb-sep" aria-hidden="true">
                            <svg width="8" height="12" viewBox="0 0 8 12" fill="none">
                                <path d="m2 2 4 4-4 4" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" />
                            </svg>
                        </span>
                    )}
                    <Crumb issue={issue} current={current} />
                </span>
            ))}
        </div>
    );
}

export type Side = "before" | "after";

interface ListProps {
    groups: ListGroup[];
    current: Repo | null;
    collapsed: Set<string>;
    collapsedGroups: Set<string>;
    // Whether a collapsed parent hides the item.
    folded: (item: ListItem) => boolean;
    onToggle: (id: string) => void;
    onToggleGroup: (first: string) => void;
    // Moves an item one place up (-1) or down (1) in the shown list.
    onStep: (id: string, by: -1 | 1) => void;
    // Set for an editor only: a row can be dragged, carrying only Raiden's row marker, and this
    // hears its start (the row's identity) and its end (null) (story #114, D8, G6, G26).
    // A header drag starts with the identity of its group's first shown row and the identities of
    // every shown row of its group (epic #159, D5, D6, G10, G14).
    onDragRow?: (id: string | null, header?: string[]) => void;
    // A row's unsynced-with-GitHub flag, by issue identity: worded status, never a control (G14).
    flags?: Map<string, string>;
    // Set for an editor only: moves the row to the previous (-1) or next (1) band (story #116).
    onShift?: (id: string, by: -1 | 1) => void;
    // Set for an editor only: moves the group under a header one place up (-1) or down (1). It takes
    // the identity of the group's first shown row (epic #159, D4). A header has no move to another band.
    onStepGroup?: (first: string, by: -1 | 1) => void;
    // The row the insertion marker of a sheet drag sits before (story #138, D6).
    markBefore?: string;
    // Set for an editor while the edit gate is shut: rows and headers say moves wait for the refresh (epic #253, D5, G11).
    waiting?: string;
}

// What a screen reader hears at a header: the nearest parent it names (epic #159, D4, G9).
function headName(chain: LiveIssue[], current: Repo | null): string {
    const parent: LiveIssue = chain[chain.length - 1]!;
    if (parent.hidden) {
        return "Group under a parent that is not visible";
    }
    const ref: string = refParts(parent.repo, parent.number, current).fullRef;
    return `Group under ${ref} ${parent.title}`;
}

// The line that marks where a dragged side-sheet row will be inserted (story #138, D6, G12).
export function DropMarker(): VNode {
    return <div class="rd-drop-marker" aria-hidden="true" />;
}

// The backlog list. Only an editor's rows can be dragged, to move the issue to another sprint's
// band; Alt+Up and Alt+Down move an item one place inside its band.
export function List({ groups, current, collapsed, collapsedGroups, folded, onToggle, onToggleGroup, onStep, onDragRow, flags, onShift, onStepGroup, markBefore, waiting }: ListProps): VNode {
    const parents = new Set(groups.flatMap((group) => group.items.flatMap((item) => item.parents)));
    const control = (issue: LiveIssue): VNode | null => parents.has(issue.id) ? (
        <button
            type="button"
            class="rd-lb-toggle"
            aria-label={`${collapsed.has(issue.id) ? "Expand" : "Collapse"} children of #${issue.number}`}
            aria-expanded={!collapsed.has(issue.id)}
            onClick={() => onToggle(issue.id)}
            onDragStart={(event: DragEvent) => event.stopPropagation()}
        >{collapsed.has(issue.id) ? "+" : "−"}</button>
    ) : null;
    // A group header takes focus itself, so its waiting note shows on hover and on focus, as a row's
    // does (epic #253, G11).
    const withWaiting = (head: VNode): VNode => (waiting === undefined ? head : <Tooltip text={waiting}>{head}</Tooltip>);
    return (
        <ul class="rd-lb-list">
            {groups.filter((group) => group.items.some((item) => !folded(item))).map((group: ListGroup) => (
                <li class="rd-lb-group" key={group.items[0]!.issue.id}>
                    {group.chain.length > 0 && markBefore === group.items.find((item) => !folded(item))?.issue.id && <DropMarker />}
                    {group.chain.length > 0 && withWaiting(
                        <div
                            class="rd-lb-head rd-text-small"
                            role="group"
                            tabIndex={0}
                            data-first={group.items[0]!.issue.id}
                            data-collapsed={collapsedGroups.has(group.items[0]!.issue.id) ? "true" : undefined}
                            aria-label={headName(group.chain, current)}
                            aria-description={waiting}
                            aria-keyshortcuts={onStepGroup ? "Alt+ArrowUp Alt+ArrowDown" : undefined}
                            draggable={onDragRow ? true : undefined}
                            onDragStart={
                                onDragRow
                                    ? (e: DragEvent) => {
                                          // The header drags its whole group, named by its first shown row (D5, D6).
                                          e.dataTransfer?.setData(MOVE_MARKER, group.items[0]!.issue.id);
                                          if (e.dataTransfer) {
                                              e.dataTransfer.effectAllowed = "move";
                                          }
                                          onDragRow(
                                              group.items[0]!.issue.id,
                                              group.items.map((i) => i.issue.id),
                                          );
                                      }
                                    : undefined
                            }
                            onDragEnd={onDragRow ? () => onDragRow(null) : undefined}
                            onKeyDown={(e: KeyboardEvent) => {
                                // Only the header itself moves its group, not a link inside it. Alt+Shift
                                // does nothing: a header has no move to another band (G16).
                                if (e.target === e.currentTarget && e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
                                    e.preventDefault();
                                    if (!e.shiftKey) {
                                        onStepGroup?.(group.items[0]!.issue.id, e.key === "ArrowUp" ? -1 : 1);
                                    }
                                }
                            }}
                            style={{ paddingLeft: `calc(2px + 16px + var(--rd-space-2) + ${(group.items[0]!.depth ?? 0)} * var(--rd-space-8))` }}
                        >
                            <button
                                type="button"
                                class="rd-lb-toggle rd-lb-head__toggle"
                                style={{ left: `calc(2px + ${(group.items[0]!.depth ?? 0)} * var(--rd-space-8))` }}
                                aria-label={`${collapsedGroups.has(group.items[0]!.issue.id) ? "Expand" : "Collapse"} group under ${group.chain[group.chain.length - 1]!.hidden ? "parent not visible" : `#${group.chain[group.chain.length - 1]!.number}`}`}
                                aria-expanded={!collapsedGroups.has(group.items[0]!.issue.id)}
                                onClick={() => onToggleGroup(group.items[0]!.issue.id)}
                                onDragStart={(event: DragEvent) => event.stopPropagation()}
                            >{collapsedGroups.has(group.items[0]!.issue.id) ? "+" : "−"}</button>
                            <HeaderTrail chain={group.chain} current={current} />
                        </div>,
                    )}
                    {!collapsedGroups.has(group.items[0]!.issue.id) && group.items.filter((item) => !folded(item)).map(({ issue, depth }) => (
                        <Fragment key={issue.id}>
                        {issue.id === markBefore && !(group.chain.length > 0 && group.items.find((item) => !folded(item))?.issue.id === issue.id) && <DropMarker />}
                        <div
                            class="rd-bl-row rd-lb-row"
                            data-num={issue.number}
                            data-id={issue.id}
                            data-depth={depth ?? 0}
                            style={{ paddingLeft: `calc(2px + ${(group.chain.length > 0 ? 1 : 0) + (depth ?? 0)} * var(--rd-space-8))` }}
                            key={issue.id}
                            aria-description={waiting}
                            aria-keyshortcuts={onShift ? "Alt+ArrowUp Alt+ArrowDown Alt+Shift+ArrowUp Alt+Shift+ArrowDown" : "Alt+ArrowUp Alt+ArrowDown"}
                            draggable={onDragRow ? true : undefined}
                            onDragStart={
                                onDragRow
                                    ? (e: DragEvent) => {
                                          // A drag that starts on the issue link drags the row and carries no link (G7).
                                          e.dataTransfer?.setData(MOVE_MARKER, issue.id);
                                          if (e.dataTransfer) {
                                              e.dataTransfer.effectAllowed = "move";
                                          }
                                          onDragRow(issue.id);
                                      }
                                    : undefined
                            }
                            onDragEnd={onDragRow ? () => onDragRow(null) : undefined}
                            onKeyDown={(e: KeyboardEvent) => {
                                if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
                                    e.preventDefault();
                                    const by: -1 | 1 = e.key === "ArrowUp" ? -1 : 1;
                                    // Alt+Shift moves the row to the neighbouring band, for an editor
                                    // only; Alt alone moves it inside its band (story #116, D9).
                                    if (e.shiftKey) {
                                        onShift?.(issue.id, by);
                                    } else {
                                        onStep(issue.id, by);
                                    }
                                }
                            }}
                        >
                            {control(issue) ?? <span class="rd-lb-toggle-space" aria-hidden="true" />}
                            {waiting === undefined ? (
                                <LiveRef issue={issue} current={current} />
                            ) : (
                                <Tooltip text={waiting} class="rd-lb-waiting">
                                    {/* The link takes focus, so it carries the note too (G11). */}
                                    <LiveRef issue={issue} current={current} note={waiting} />
                                </Tooltip>
                            )}
                            {flags?.has(issue.id) && <span class="rd-pill rd-pill--attention rd-lb-flag">{flags.get(issue.id)}</span>}
                        </div>
                        </Fragment>
                    ))}
                </li>
            ))}
        </ul>
    );
}

interface LoadStatusProps {
    state: LoadState;
    onRetry: () => void;
}

// The page's load while it runs, or its named failure and the one Try again that reruns it (D5).
export function LoadStatus({ state, onRetry }: LoadStatusProps): VNode | null {
    if (state === null) {
        return (
            <p class="rd-backlog__empty rd-lb-status rd-text-small" role="status">
                Loading the backlog from GitHub…
            </p>
        );
    }
    if (state.ok) {
        return null;
    }
    return (
        <div class="rd-backlog__empty rd-lb-failed">
            <p class="rd-lb-status rd-text-small" role="status">
                {MESSAGES[state.cause]}
            </p>
            <button type="button" class="rd-btn rd-lb-retry" onClick={onRetry}>
                Try again
            </button>
        </div>
    );
}
