import type { ComponentChildren, VNode } from "preact";

export type TabId = "overview" | "subissues" | "planning" | "history" | "comments";

export const TABS: readonly { id: TabId; name: string }[] = [
    { id: "overview", name: "Overview" },
    { id: "subissues", name: "Sub-issues" },
    { id: "planning", name: "Planning" },
    { id: "history", name: "History" },
    { id: "comments", name: "Comments" },
];

// The tab Left or Right moves to from the given one, wrapping, or null for any other key.
export function stepTab(from: TabId, key: string): TabId | null {
    const step: number = key === "ArrowRight" ? 1 : key === "ArrowLeft" ? -1 : 0;
    if (step === 0) {
        return null;
    }
    const at: number = TABS.findIndex((t) => t.id === from);
    return TABS[(at + step + TABS.length) % TABS.length]!.id;
}

export interface TabCount {
    count: number;
    // Drawn in the danger colour.
    alert?: boolean;
}

// The number on the Sub-issues tab: GitHub's total, else the length of the list, else not known.
export function subIssueCount(total: number | null, listed: number | null): number | undefined {
    return total ?? listed ?? undefined;
}

export interface SubIssueProgress {
    done: number;
    total: number;
    // Sub-issues GitHub counts that the list does not hold.
    unlisted: number;
}

// A closed sub-issue is done.
export function subIssueProgress(states: string[], total: number | null): SubIssueProgress {
    return {
        done: states.filter((s) => s === "closed").length,
        total: states.length,
        unlisted: Math.max(0, (total ?? states.length) - states.length),
    };
}

export interface DependencyTotals {
    blockedBy: number;
    blocking: number;
    openBlockers: number;
}

// The number on the Planning tab, red while a blocker is open. Unknown totals give no number.
export function planningTabCount(totals: DependencyTotals | undefined): TabCount | undefined {
    return totals && { count: totals.blockedBy + totals.blocking, alert: totals.openBlockers > 0 };
}

const tabId = (id: TabId): string => `rd-issue-tab-${id}`;
const panelId = (id: TabId): string => `rd-issue-panel-${id}`;

interface IssueTabsProps {
    selected: TabId;
    counts: Partial<Record<TabId, TabCount>>;
    onSelect: (tab: TabId) => void;
}

export function IssueTabs({ selected, counts, onSelect }: IssueTabsProps): VNode {
    const onKeyDown = (e: KeyboardEvent, from: TabId): void => {
        const to: TabId | null = stepTab(from, e.key);
        if (to === null) {
            return;
        }
        e.preventDefault();
        e.stopPropagation();
        onSelect(to);
        // Looked up among the siblings: the document does not find a tab inside a shadow root.
        (e.currentTarget as HTMLElement).parentElement?.querySelector<HTMLElement>(`#${tabId(to)}`)?.focus();
    };
    return (
        <div class="rd-issue-tabs" role="tablist" aria-label="Issue views">
            {TABS.map(({ id, name }) => {
                const count: TabCount | undefined = counts[id];
                return (
                    <button
                        key={id}
                        type="button"
                        class="rd-issue-tab"
                        role="tab"
                        id={tabId(id)}
                        aria-controls={panelId(id)}
                        aria-selected={id === selected}
                        tabIndex={id === selected ? 0 : -1}
                        onClick={() => onSelect(id)}
                        onKeyDown={(e: KeyboardEvent) => onKeyDown(e, id)}
                    >
                        {name}
                        {count && <span class={`rd-issue-tab__count${count.alert ? " rd-issue-tab__count--danger" : ""}`}>{count.count}</span>}
                    </button>
                );
            })}
        </div>
    );
}

export function IssueTabPanel({ id, selected, children }: { id: TabId; selected: TabId; children?: ComponentChildren }): VNode {
    return (
        <section role="tabpanel" id={panelId(id)} aria-labelledby={tabId(id)} tabIndex={0} hidden={id !== selected}>
            {children}
        </section>
    );
}
