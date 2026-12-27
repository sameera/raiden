import type { VNode } from "preact";
import { IssueLink, RefRepo, refParts, type RefParts } from "./links.tsx";
import { useRepo } from "./repo.tsx";
import type { ParentRef, ParentState } from "./relations.ts";
import { WorkItemIcon } from "./workitemicon.tsx";

export function stateText(state: string, reason: string | null): string {
    if (state !== "closed") {
        return "Open";
    }
    return reason === "not_planned" ? "Closed as not planned" : reason === "duplicate" ? "Closed as duplicate" : "Closed";
}

interface StateBadgeProps {
    state: string;
    reason: string | null;
    openBlockers: number;
    // Called when the "Blocked" badge is clicked; the other badges do nothing.
    onBlocked: () => void;
}

// The strip's status badge. A closed issue reads closed whatever still blocks it.
export function StateBadge({ state, reason, openBlockers, onBlocked }: StateBadgeProps): VNode {
    const blocked: boolean = state !== "closed" && openBlockers > 0;
    const tone: string = state === "closed" ? "done" : blocked ? "danger" : "success";
    const pill: VNode = <span class={`rd-pill rd-pill--${tone} rd-issue-sheet__state`}>{blocked ? "Blocked" : stateText(state, reason)}</span>;
    if (!blocked) {
        return pill;
    }
    return (
        <button type="button" class="rd-issue-sheet__blocked" onClick={onBlocked}>
            {pill}
        </button>
    );
}

const NEXUS_LABELS: string[] = ["needs-refinement", "needs-design", "in-progress"];

// The Nexus pipeline labels among an issue's label names, in pipeline order, once each.
export function nexusLabels(names: string[]): string[] {
    const held: Set<string> = new Set(names.map((name) => name.toLowerCase()));
    return NEXUS_LABELS.filter((name) => held.has(name));
}

export function NexusLabels({ labels }: { labels: string[] }): VNode | null {
    if (labels.length === 0) {
        return null;
    }
    return (
        <span class="rd-issue-sheet__nexus" aria-label="Nexus labels">
            {labels.map((name) => (
                <span key={name} class="rd-pill">{name}</span>
            ))}
        </span>
    );
}

function Parent({ parent }: { parent: ParentRef }): VNode {
    const current = useRepo();
    const parts: RefParts = refParts(parent.repo, parent.num, current);
    return (
        <IssueLink class="rd-ref" href={parent.href} repo={parent.repo} num={parent.num} title={parent.title} label={parts.repoLabel === null ? undefined : `${parts.fullRef} ${parent.title}`}>
            <span class="rd-ref__icon" data-kind={parent.kind ?? "unknown"} role="img" aria-label={parent.kind ?? "Issue"}><WorkItemIcon kind={parent.kind} /></span>
            <span class="rd-ref__num">{parts.num}</span>
            <span class="rd-ref__title">{parent.title}</span>
            <RefRepo parts={parts} repo={parent.repo} />
        </IssueLink>
    );
}

// The parent, or what is not known about it. "Top level" is said only for a known absence
// (epic #296, D2). `reason` is why the read failed, when it did. `announce` makes a loading or
// failed state a live region.
export function ParentValue({ state, reason, announce }: { state: ParentState; reason: string; announce?: boolean }): VNode {
    switch (state.status) {
        case "link":
            return <Parent parent={state.parent} />;
        case "loading":
            return <span role={announce ? "status" : undefined}>Loading the parent.</span>;
        case "failed":
            return <span role={announce ? "alert" : undefined}>The parent could not be loaded. {reason}</span>;
        case "hidden":
            return <span>The parent is not visible to you.</span>;
        case "none":
            return <span>Top level · no parent</span>;
    }
}

export function ParentLine({ state, reason }: { state: ParentState; reason: string }): VNode {
    return (
        <div class={`rd-issue-sheet__parent${state.status === "none" ? " rd-issue-sheet__parent--none" : ""}`}>
            {state.status === "link" && <span class="rd-issue-sheet__parent-label">Parent</span>}
            <ParentValue state={state} reason={reason} announce />
        </div>
    );
}
