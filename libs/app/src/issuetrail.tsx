import type { VNode } from "preact";
import type { SheetTarget } from "./issuesheet.tsx";
import { RefRepo, refParts, type RefParts } from "./links.tsx";
import { useRepo } from "./repo.tsx";
import { WorkItemIcon, type WorkItemKind } from "./workitemicon.tsx";

// An issue Back returns to. The kind is left out when the issue was never read, so Back never draws
// a type it does not know (epic #296, G1).
export interface TrailEntry {
    target: SheetTarget;
    kind?: WorkItemKind | null;
}

// A move from inside the sheet adds the issue left behind. An open from outside starts over
// (epic #296, D5).
export function pushTrail(trail: TrailEntry[], left: TrailEntry, fromInside: boolean): TrailEntry[] {
    return fromInside ? [...trail, left] : [];
}

// The issue Back returns to and what is left of the trail, or null when there is none.
export function popTrail(trail: TrailEntry[]): { entry: TrailEntry; rest: TrailEntry[] } | null {
    const entry: TrailEntry | undefined = trail[trail.length - 1];
    return entry ? { entry, rest: trail.slice(0, -1) } : null;
}

export function IssueTrail({ from, onBack }: { from: TrailEntry; onBack: () => void }): VNode {
    const current = useRepo();
    const { target, kind } = from;
    const parts: RefParts = refParts(target.repo, target.num, current);
    return (
        <div class="rd-issue-sheet__trail">
            <button type="button" class="rd-btn rd-btn--sm rd-btn--ghost" aria-label={`Back to ${parts.fullRef} ${target.title}`} onClick={onBack}>
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                    <path d="M9.5 3.5 5 8l4.5 4.5" />
                </svg>
                Back
            </button>
            <span class="rd-ref rd-issue-sheet__trail-ref">
                {kind !== undefined && <span class="rd-ref__icon" data-kind={kind ?? "unknown"} role="img" aria-label={kind ?? "Issue"}><WorkItemIcon kind={kind} /></span>}
                <span class="rd-ref__num">{parts.num}</span>
                <span class="rd-ref__title">{target.title}</span>
                <RefRepo parts={parts} repo={target.repo} />
            </span>
        </div>
    );
}
