import type { ComponentChildren, VNode } from "preact";
import { IssueLink, RefRepo, refParts, type RefParts } from "./links.tsx";
import { useRepo } from "./repo.tsx";
import type { Blocker, Dependencies, Related } from "./relations.ts";
import { WorkItemIcon, type WorkItemKind } from "./workitemicon.tsx";

// The issue the sheet shows. `open` is undefined when its state was not read.
export interface ShownIssue {
    repo: string;
    num: number;
    open: boolean | undefined;
}

export interface DepNode {
    issue: Related;
    // The line that joins the node to the trunk.
    line: "open" | "resolved" | "waiting";
    word: "Open" | "Closed" | "Waiting";
    // What blocks an open blocker: the ones named, and how many more there are.
    blockers: Related[];
    more: number;
}

export interface DepSide {
    total: number;
    nodes: DepNode[];
    // Issues GitHub counts that cannot be listed.
    unlisted: number;
}

export interface DepTree {
    blockedBy: DepSide;
    blocking: DepSide;
    openBlockers: number;
}

const NAMED: number = 3;

const same = (a: { repo: string; num: number }, b: { repo: string; num: number }): boolean => a.num === b.num && a.repo.toLowerCase() === b.repo.toLowerCase();

const stateWord = (issue: Related): "Open" | "Closed" => (issue.state === "open" ? "Open" : "Closed");

// Only an open blocker names what blocks it: its open blockers other than the shown issue, one step
// only (epic #296, D9).
function blockerNode(blocker: Blocker, shown: ShownIssue, waitsOnShown: boolean): DepNode {
    const node: DepNode = { issue: blocker, line: blocker.state === "open" ? "open" : "resolved", word: stateWord(blocker), blockers: [], more: 0 };
    if (blocker.state !== "open") {
        return node;
    }
    const open: Related[] = blocker.blockers.filter((b) => b.state === "open");
    const others: Related[] = open.filter((b) => !same(b, shown));
    // The shown issue blocks this blocker too when the two block each other.
    const self: number = others.length < open.length || (waitsOnShown && shown.open === true) ? 1 : 0;
    const blockers: Related[] = others.slice(0, NAMED);
    return { ...node, blockers, more: Math.max(0, blocker.openBlockers - self - blockers.length) };
}

export function dependencyTree(dependencies: Dependencies, shown: ShownIssue): DepTree {
    const { blockedBy, blocking, blockedByTotal, blockingTotal, openBlockers } = dependencies;
    const side = (total: number, nodes: DepNode[]): DepSide => ({ total, nodes, unlisted: total - nodes.length });
    return {
        blockedBy: side(blockedByTotal, blockedBy.map((b) => blockerNode(b, shown, blocking.some((w) => same(w, b))))),
        blocking: side(
            blockingTotal,
            blocking.map((issue) => ({ issue, line: "waiting", word: issue.state === "open" && shown.open === true ? "Waiting" : stateWord(issue), blockers: [], more: 0 })),
        ),
        openBlockers,
    };
}

export function dependencySummary({ blockedBy, blockedByTotal, blockingTotal, openBlockers }: Dependencies): string {
    if (blockedByTotal === 0 && blockingTotal === 0) {
        return "No dependencies recorded.";
    }
    const unlisted: number = blockedByTotal - blockedBy.length;
    // With none known to be open and some not listed, "0 open" would claim more than is known.
    const open: string = openBlockers > 0 ? ` (${openBlockers} open)` : blockedByTotal === 0 ? "" : unlisted > 0 ? ` (${unlisted} not shown)` : " (0 open)";
    return `Blocked by ${blockedByTotal} ${blockedByTotal === 1 ? "issue" : "issues"}${open}, blocks ${blockingTotal}.`;
}

// A related issue's reference, the shared issue link (epic #296, D6).
function DepLink({ issue, class: className, glyph }: { issue: Related; class: string; glyph?: boolean }): VNode {
    const current = useRepo();
    const parts: RefParts = refParts(issue.repo, issue.num, current);
    return (
        <IssueLink class={`rd-ref ${className}`} href={issue.href} repo={issue.repo} num={issue.num} title={issue.title} label={parts.repoLabel === null ? undefined : `${parts.fullRef} ${issue.title}`}>
            {glyph && <Glyph kind={issue.kind} />}
            <span class="rd-ref__num">{parts.num}</span>
            <span class="rd-ref__title">{issue.title}</span>
            <RefRepo parts={parts} repo={issue.repo} />
        </IssueLink>
    );
}

function Glyph({ kind }: { kind: WorkItemKind | null }): VNode {
    return <span class="rd-ref__icon" data-kind={kind ?? "unknown"} role="img" aria-label={kind ?? "Issue"}><WorkItemIcon kind={kind} /></span>;
}

function BlockerNames({ node }: { node: DepNode }): VNode | null {
    if (node.blockers.length === 0 && node.more === 0) {
        return null;
    }
    return (
        <div class="rd-dep-chain">
            <span>blocked by</span>
            {node.blockers.map((b) => (
                <DepLink key={`${b.repo}#${b.num}`} issue={b} class="rd-dep-chain__ref" />
            ))}
            {node.more > 0 && <span>{node.blockers.length > 0 ? ` and ${node.more} more` : ` ${node.more} more`}</span>}
        </div>
    );
}

const WORD_CLASS: Record<DepNode["line"], Record<DepNode["word"], string>> = {
    open: { Open: " rd-dep-node__state--danger", Closed: "", Waiting: "" },
    resolved: { Open: "", Closed: " rd-dep-node__state--done", Waiting: "" },
    waiting: { Open: "", Closed: " rd-dep-node__state--done", Waiting: "" },
};

// One row: its stretch of line, drawn by CSS, and the node. Nothing is measured.
function Row({ node }: { node: DepNode }): VNode {
    return (
        <li class={`rd-dep-tree__row rd-dep-tree__row--${node.line}`}>
            <span class="rd-dep-tree__rail" aria-hidden="true" />
            <div class={`rd-dep-node${node.issue.state === "closed" ? " rd-dep-node--resolved" : ""}`}>
                <DepLink issue={node.issue} class="rd-dep-node__open" glyph />
                <span class={`rd-dep-node__state${WORD_CLASS[node.line][node.word]}`}>{node.word}</span>
                <BlockerNames node={node} />
            </div>
        </li>
    );
}

const moreText = (count: number): string => `${count} more not shown`;

export interface ShownNode {
    num: number;
    title: string;
    repo: string;
    // Left out when the issue was not read, so no type or state is claimed.
    kind?: WorkItemKind | null;
    state?: { open: boolean; text: string };
}

function Tree({ tree, shown }: { tree: DepTree; shown: ShownNode }): VNode {
    const current = useRepo();
    const parts: RefParts = refParts(shown.repo, shown.num, current);
    const { blockedBy, blocking, openBlockers } = tree;
    const rows = (side: DepSide): VNode[] => side.nodes.map((n) => <Row key={`${n.issue.repo}#${n.issue.num}`} node={n} />);
    return (
        <div class="rd-deps__tree">
            <div class="rd-deps__group">
                <h4 class={`rd-deps__group-head${openBlockers > 0 ? " rd-deps__group-head--danger" : ""}`}>Blocked by {blockedBy.total}</h4>
                {blockedBy.total === 0 && <p class="rd-deps__empty">Nothing blocks it</p>}
                {/* Above the rows: below them it would sit across the trunk. */}
                {blockedBy.unlisted > 0 && <p class="rd-deps__more">{moreText(blockedBy.unlisted)}</p>}
                {blockedBy.nodes.length > 0 && (
                    <ul class={`rd-dep-tree rd-dep-tree--in rd-dep-tree--${openBlockers > 0 ? "open" : "resolved"}`} aria-label="Issues that block this one">
                        {rows(blockedBy)}
                    </ul>
                )}
            </div>
            <div class="rd-deps__group rd-deps__group--this">
                <div class="rd-dep-node rd-dep-node--this" aria-current="true">
                    <span class="rd-ref rd-dep-node__open">
                        {shown.kind !== undefined && <Glyph kind={shown.kind} />}
                        <span class="rd-ref__num">{parts.num}</span>
                        <span class="rd-ref__title">{shown.title}</span>
                        <RefRepo parts={parts} repo={shown.repo} />
                    </span>
                    {shown.state && <span class="rd-dep-node__state">{shown.state.text}</span>}
                </div>
            </div>
            <div class="rd-deps__group">
                <h4 class="rd-deps__group-head">Blocks {blocking.total}</h4>
                {blocking.total === 0 && <p class="rd-deps__empty">Nothing waits on it</p>}
                {blocking.nodes.length > 0 && (
                    <ul class="rd-dep-tree rd-dep-tree--out" aria-label="Issues this one blocks">
                        {rows(blocking)}
                    </ul>
                )}
                {blocking.unlisted > 0 && <p class="rd-deps__more">{moreText(blocking.unlisted)}</p>}
            </div>
        </div>
    );
}

const PILL: Record<DepNode["word"], string> = { Open: "rd-pill--success", Closed: "rd-pill--done", Waiting: "" };

// The same relations as the tree, read in order.
function Lists({ tree }: { tree: DepTree }): VNode {
    const list = (name: string, empty: string, side: DepSide): VNode => (
        <div>
            <h4 class="rd-issue-deps__list-head">{name}</h4>
            {side.total === 0 && <p class="rd-deps__empty">{empty}</p>}
            {side.nodes.length > 0 && (
                <ul class="rd-issue-deps__list">
                    {side.nodes.map((n) => (
                        <li key={`${n.issue.repo}#${n.issue.num}`}>
                            <DepLink issue={n.issue} class="rd-issue-deps__ref" glyph />
                            <span class={`rd-pill ${PILL[n.word]}`}>{n.word}</span>
                            <BlockerNames node={n} />
                        </li>
                    ))}
                </ul>
            )}
            {side.unlisted > 0 && <p class="rd-deps__more">{moreText(side.unlisted)}</p>}
        </div>
    );
    return (
        <div class="rd-issue-deps__lists">
            {list("Blocked by", "Nothing blocks it", tree.blockedBy)}
            {list("Blocks", "Nothing waits on it", tree.blocking)}
        </div>
    );
}

// The numbers of the summary stand out.
function emphasised(text: string): ComponentChildren {
    return text.split(/(\d+)/).map((part, i) => (i % 2 === 1 ? <b key={i}>{part}</b> : part));
}

interface IssueDepsProps {
    // Undefined while the dependencies are loading or after they failed to load.
    dependencies: Dependencies | undefined;
    // What the sheet says instead: that they are loading, or why they failed.
    unknown: string;
    // How a screen reader hears it: a status while loading, an alert after a failure.
    announce?: "status" | "alert";
    shown: ShownNode;
}

// The Planning tab's Dependencies section (epic #296, D8, D10). With no dependencies read there is
// no tree, so nothing reads as an absence.
export function IssueDeps({ dependencies, unknown, announce, shown }: IssueDepsProps): VNode {
    const tree: DepTree | undefined = dependencies && dependencyTree(dependencies, { repo: shown.repo, num: shown.num, open: shown.state?.open });
    return (
        <div class="rd-issue-deps">
            <h3 class="rd-issue-deps__heading">Dependencies</h3>
            <p class="rd-issue-deps__summary">{dependencies ? emphasised(dependencySummary(dependencies)) : <span key={announce} role={announce}>{unknown}</span>}</p>
            {tree && <Tree tree={tree} shown={shown} />}
            <div class="rd-issue-deps__legend" aria-hidden="true">
                <span><i class="rd-issue-deps__legend-line--open" />Open blocker</span>
                <span><i class="rd-issue-deps__legend-line--resolved" />Resolved</span>
                <span><i />Waiting</span>
                <span>Arrows point at the issue that waits</span>
            </div>
            <details class="rd-issue-deps__more">
                <summary class="rd-issue-deps__more-summary">Show as a list</summary>
                {tree ? <Lists tree={tree} /> : <p class="rd-deps__empty">{unknown}</p>}
            </details>
        </div>
    );
}
