import type { VNode } from "preact";
import type { GitHubFailureKind } from "@raiden/shared";
import type { SubIssueProgress } from "./issuetabs.tsx";
import { ParentValue } from "./issuestrip.tsx";
import type { ParentState, RelationsRead } from "./relations.ts";

export type SprintAnswer = { status: "sprint"; name: string } | { status: "unplanned" } | { status: "elsewhere" } | { status: "loading" } | { status: "unknown" };

export interface SprintQuestion {
    // The page's sprints, or undefined while the page has no sprint data.
    sprints: { id: string; name: string }[] | undefined;
    // The sprint Grooming places the issue in, null for none, undefined when not read.
    band: string | null | undefined;
    // The issue is of the repository the page shows.
    own: boolean;
    // A read that would answer is still in flight.
    pending: boolean;
}

// An absence is said only from loaded sprint data. Another repository's issue may be planned
// there, so it is never called Unplanned (epic #296, D7).
export function sprintAnswer({ sprints, band, own, pending }: SprintQuestion): SprintAnswer {
    if (!sprints || band === undefined) {
        return { status: pending ? "loading" : "unknown" };
    }
    const sprint: { name: string } | undefined = sprints.find((s) => s.id === band);
    if (sprint) {
        return { status: "sprint", name: sprint.name };
    }
    return { status: own ? "unplanned" : "elsewhere" };
}

export type BlockedByFact =
    | { status: "loading" }
    | { status: "failed"; kind: GitHubFailureKind }
    | { status: "nothing" }
    | { status: "clear" }
    // No listed or counted blocker is open, but some cannot be listed.
    | { status: "unlisted"; unlisted: number }
    | { status: "open"; open: number; unlisted: number };

export function blockedByFact(read: RelationsRead | null): BlockedByFact {
    if (read === null) {
        return { status: "loading" };
    }
    if (read.status === "failed" || !read.dependencies) {
        return { status: "failed", kind: read.status === "failed" ? read.kind : "other" };
    }
    const { blockedBy, blockedByTotal, openBlockers } = read.dependencies;
    const unlisted: number = blockedByTotal - blockedBy.length;
    if (blockedByTotal === 0) {
        return { status: "nothing" };
    }
    if (openBlockers > 0) {
        return { status: "open", open: openBlockers, unlisted };
    }
    return unlisted > 0 ? { status: "unlisted", unlisted } : { status: "clear" };
}

export function BlockedByValue({ fact, reason }: { fact: BlockedByFact; reason: string }): VNode {
    switch (fact.status) {
        case "loading":
            return <span role="status">Loading the dependencies.</span>;
        case "failed":
            return <span role="alert">The dependencies could not be loaded. {reason}</span>;
        case "nothing":
            return <span>Nothing</span>;
        case "clear":
            return <span class="rd-issue-facts__value--success">None open</span>;
        case "unlisted":
            return <span>{fact.unlisted} more not shown</span>;
        case "open":
            return (
                <>
                    <span class="rd-issue-facts__value--danger">{fact.open} open</span>
                    {fact.unlisted > 0 && <span> · {fact.unlisted} more not shown</span>}
                </>
            );
    }
}

const SPRINT_TEXT: Record<Exclude<SprintAnswer["status"], "sprint">, string> = {
    unplanned: "Unplanned",
    elsewhere: "Not in this repository's sprints",
    loading: "Loading the sprint.",
    unknown: "Not known",
};

interface IssueFactsProps {
    parent: ParentState;
    parentReason: string;
    sprint: SprintAnswer;
    subTotal: number | undefined;
    // The same count the Sub-issues panel heads its list with, or null without a list.
    progress: SubIssueProgress | null;
    listLoading: boolean;
    noSubIssues: boolean;
    blocked: BlockedByFact;
    blockedReason: string;
}

// The done count needs every sub-issue listed, so a partial or unread list gives the total alone.
function subIssuesText({ subTotal, progress, listLoading, noSubIssues }: IssueFactsProps): string {
    if (progress && progress.unlisted === 0) {
        return `${progress.done} of ${progress.total} done`;
    }
    if (noSubIssues && subTotal === 0) {
        return "0 of 0 done";
    }
    if (subTotal === undefined) {
        return listLoading ? "Loading the sub-issues." : "Not known";
    }
    return `${subTotal} · ${listLoading ? "loading the done count" : "done count not known"}`;
}

// The Planning tab's four facts. None can be edited.
export function IssueFacts(props: IssueFactsProps): VNode {
    const { parent, parentReason, sprint, blocked, blockedReason } = props;
    const row = (name: string, value: VNode | string): VNode => (
        <div class="rd-issue-facts__row">
            <dt>{name}</dt>
            <dd>{value}</dd>
        </div>
    );
    return (
        <dl class="rd-issue-facts">
            {row("Parent", <ParentValue state={parent} reason={parentReason} />)}
            {row("Sprint", sprint.status === "sprint" ? sprint.name : SPRINT_TEXT[sprint.status])}
            {row("Sub-issues", subIssuesText(props))}
            {row("Blocked by", <BlockedByValue fact={blocked} reason={blockedReason} />)}
        </dl>
    );
}
