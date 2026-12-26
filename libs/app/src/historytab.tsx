// The History tab of the Issue View sheet (epic #364, story #395). The read starts the first time the
// lead opens the tab and its answer stays with the open sheet (D5). Words and next steps show as
// plain text, exactly as saved. In the current sprint, the days with no update show too (story #396),
// and a chart of each step's % remaining (story #397).
import type { VNode } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { GitHubGateway } from "./gateway.ts";
import { chartOf, type Chart } from "./chart.ts";
import { HistoryChart } from "./historychart.tsx";
import { dayList, formatDate, gapRange, historySprint, loadHistory, runningSteps, type HistoryDay, type HistoryEntry, type HistoryRead, type HistorySprint, type HistoryUpdate, type RunningStep } from "./history.ts";
import type { SprintAnswer } from "./issuefacts.tsx";
import type { Sprint } from "./groomingsync.ts";
import { NOT_A_MEMBER } from "./notmember.ts";
import { localToday } from "./progress.ts";

export interface HistoryView {
    // The lead's date, fixed when the read started.
    today: string;
    // Null while the read is under way.
    read: HistoryRead | null;
}

interface Held extends HistoryView {
    of: object;
    person: string | undefined;
    attempt: symbol;
}

export interface IssueHistory {
    view: HistoryView | null;
    retry: () => void;
}

// `of` stands for the issue the sheet shows: a new one drops the answer, and so does another person.
export function useIssueHistory(
    gateway: GitHubGateway | undefined,
    of: { target: { repo: string; num: number } } | null,
    person: string | undefined,
    wanted: boolean,
): IssueHistory {
    const [held, setHeld] = useState<Held | null>(null);
    const current: Held | null = held && held.of === of && held.person === person ? held : null;
    const start = (): void => {
        if (!gateway || !of) {
            return;
        }
        const attempt: symbol = Symbol();
        const today: string = localToday();
        setHeld({ of, person, attempt, today, read: null });
        void loadHistory(gateway, of.target.repo, of.target.num, today).then((read: HistoryRead) => {
            // An answer for an earlier issue, person or attempt is dropped.
            setHeld((now: Held | null) => (now?.attempt === attempt ? { ...now, read } : now));
        });
    };
    useEffect(() => {
        if (current) {
            return;
        }
        if (wanted && of) {
            start();
        } else {
            setHeld(null);
        }
    }, [of, person, wanted]);
    return { view: current, retry: start };
}

function NextSteps({ steps, today }: { steps: RunningStep[]; today: string }): VNode {
    return (
        <section class="rd-history__now" aria-labelledby="rd-history-now-heading">
            <h3 id="rd-history-now-heading" class="rd-history__heading">Next step</h3>
            <ul class="rd-history__list">
                {steps.map((step: RunningStep) => (
                    <li key={step.engineer}>
                        <span class="rd-history__who">{step.login}</span>
                        <p class="rd-history__step">{step.text}</p>
                        <div class="rd-history__meta rd-text-small">
                            <span>ETA {formatDate(step.eta, today)}</span>
                            {step.eta === today && <span class="rd-pill rd-pill--attention">ETA is today</span>}
                            {step.eta < today && <span class="rd-pill rd-pill--danger">ETA has passed</span>}
                            {step.moved && <span>First ETA {formatDate(step.firstEta, today)}</span>}
                        </div>
                    </li>
                ))}
            </ul>
        </section>
    );
}

function Entry({ entry, listed, today }: { entry: HistoryEntry; listed: string; today: string }): VNode {
    return (
        <li class="rd-history__entry">
            <div class="rd-history__meta rd-text-small">
                <span class="rd-history__who">{entry.login}</span>
                {entry.blocked && <span class="rd-pill rd-pill--danger">Blocked</span>}
                {entry.noChange && <span class="rd-pill">No change</span>}
                {entry.day !== listed && <span>Dated {formatDate(entry.day, today)}</span>}
            </div>
            {entry.words !== "" && <p class="rd-history__words">{entry.words}</p>}
            {entry.nextStep !== "" && (
                <div class="rd-history__next">
                    <div class="rd-history__meta rd-text-small">
                        <span>Next step</span>
                        <span>
                            ETA {formatDate(entry.eta, today)}
                            {entry.previousEta !== undefined && `, was ${formatDate(entry.previousEta, today)}`}
                        </span>
                    </div>
                    <p class="rd-history__step">{entry.nextStep}</p>
                </div>
            )}
        </li>
    );
}

// What the sheet already knows of the issue's sprint: the Sprint fact and what it came from (D6).
export interface HistoryPlacement {
    answer: SprintAnswer;
    band: string | null | undefined;
    sprints: Sprint[] | undefined;
}

const SPRINT_NOTES: Partial<Record<HistorySprint["status"], string>> = {
    loading: "The sprint is loading. Days with no update will show once it has.",
    unknown: "The sprint is not known, so days with no update are not shown.",
};

interface UpdatesProps {
    updates: HistoryUpdate[];
    today: string;
    // Null for an open issue, "" for a closed one whose closing day GitHub did not give.
    closedOn: string | null;
    placement: HistoryPlacement;
    // An epic shows no chart (D10).
    epic: boolean;
}

function Updates({ updates, today, closedOn, placement, epic }: UpdatesProps): VNode {
    // A closed issue names no step (D13).
    const steps: RunningStep[] = closedOn === null ? runningSteps(updates) : [];
    const sprint: HistorySprint = historySprint(placement.answer, placement.band, placement.sprints, today);
    const note: string | undefined = SPRINT_NOTES[sprint.status];
    const chart: Chart | null = !epic && sprint.status === "current" ? chartOf(updates, sprint.sprint, today, closedOn) : null;
    return (
        <div class="rd-history">
            {updates.length === 0 && <p class="rd-issue-sheet__empty">No updates yet</p>}
            {steps.length > 0 && <NextSteps steps={steps} today={today} />}
            {note && (
                <p class="rd-issue-sheet__status rd-text-small" role="status">
                    {note}
                </p>
            )}
            {chart && <HistoryChart chart={chart} today={today} />}
            {dayList(updates, today, gapRange(sprint, today, closedOn)).map((day: HistoryDay) => (
                <section key={day.day} class="rd-history__day">
                    <h3 class="rd-history__heading">{formatDate(day.day, today, "short")}</h3>
                    {day.entries.length === 0 && <p class="rd-history__note rd-text-small">No update</p>}
                    {day.noChange && <p class="rd-history__note rd-text-small">No change</p>}
                    {day.entries.length > 0 && (
                        <ul class="rd-history__list">
                            {day.entries.map((entry: HistoryEntry) => (
                                <Entry key={`${entry.engineer} ${entry.day}`} entry={entry} listed={day.day} today={today} />
                            ))}
                        </ul>
                    )}
                </section>
            ))}
        </div>
    );
}

interface HistoryPanelProps {
    view: HistoryView | null;
    closedOn: string | null;
    placement: HistoryPlacement;
    epic: boolean;
    onRetry: () => void;
}

export function HistoryPanel({ view, closedOn, placement, epic, onRetry }: HistoryPanelProps): VNode {
    const read: HistoryRead | null = view?.read ?? null;
    if (!view || !read) {
        return (
            <p class="rd-issue-sheet__status rd-text-small" role="status">
                Loading the history.
            </p>
        );
    }
    // Trying again cannot give the person a role, so this one has no button (epic #393, D5).
    if (!read.ok && read.why === "not-a-member") {
        return (
            <p class="rd-issue-sheet__status" role="status">
                {NOT_A_MEMBER}
            </p>
        );
    }
    if (!read.ok) {
        return (
            <div class="rd-history">
                <p class="rd-issue-sheet__status" role="alert">
                    {read.why === "too-long" ? "This issue's history is too long to show." : "The history could not be loaded."}
                </p>
                <button type="button" class="rd-btn rd-btn--sm rd-history__retry" onClick={onRetry}>
                    Try again
                </button>
            </div>
        );
    }
    return <Updates updates={read.updates} today={view.today} closedOn={closedOn} placement={placement} epic={epic} />;
}
