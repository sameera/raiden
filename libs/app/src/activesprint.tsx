// The Active Sprint page (epic #363, stories #384, #385 and #386). It lists the current sprint's
// issues and the open ones carried over from ended sprints (epic #414, story #415). With no current
// sprint it says so, names the next one and lists the carried issues below (story #417, D9). It reads everything again each time it opens, on
// Try again and when the repository changes, keeps the answer in page memory only and writes
// nothing (D1). The list shows as soon as it is complete; the updates and pull requests load after it
// and each can fail and be tried again alone. A person who is not a member of a public repository sees
// an explanation in place of the content (epic #393, D3). An issue opens in the issue sheet, which offers no sprint change here (D4).
import type { VNode } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";
import { carriedFrom, groupByEpic } from "./activegroups.ts";
import { ActiveList, shortDate, type Pulls } from "./activelist.tsx";
import type { LiveIssue } from "./backlogload.ts";
import type { GitHubGateway } from "./gateway.ts";
import { Eyebrow } from "./eyebrow.tsx";
import { useIssueLayout, type IssueSprintData } from "./issuesheet.tsx";
import { MESSAGES, type LiveSource, type LoadCause } from "./livebacklog.tsx";
import { NOT_A_MEMBER } from "./notmember.ts";
import { localToday } from "./progress.ts";
import { useRepo, type Repo } from "./repo.tsx";
import { loadPulls } from "./pullsread.ts";
import type { Turn } from "./sectionturns.ts";
import { loadActiveSprint, type ActiveLoad } from "./sprintread.ts";
import { loadUpdates, NOT_SHOWN, type SprintUpdates } from "./updatesread.ts";

const CAUSES: Record<LoadCause, string> = {
    ...MESSAGES,
    "signed-out": "You are signed out of GitHub. Sign in to see the sprint.",
    "backend-unavailable": "Raiden's backend is not available, so the sprint could not load.",
    other: "The sprint's issues could not load.",
};

export type LoadedSprint = Extract<ActiveLoad, { ok: true }>;

export const NO_ISSUES: string = "No issues to show in this sprint.";

// The sprint's name and dates, as the page and each All Projects section head it.
export function sprintTitle(sprint: NonNullable<LoadedSprint["sprint"]>): string {
    return `${sprint.name} · ${shortDate(sprint.start)} – ${shortDate(sprint.end)}`;
}

// What is said above the list: that there is no current sprint, and what GitHub did not show.
export function SprintNotes({ load }: { load: LoadedSprint }): VNode {
    return (
        <>
            {!load.sprint && (
                <p class="rd-page__placeholder" role="status">
                    {`There is no current sprint. ${load.next ? `The next sprint, ${load.next.name}, starts ${shortDate(load.next.start)}.` : "No next sprint is planned."}`}
                </p>
            )}
            {load.unreadable > 0 && (
                <p class="rd-lb-unreadable rd-text-small" role="note">
                    {load.unreadable === 1
                        ? "1 issue in this sprint is not shown, because GitHub did not show it to you."
                        : `${load.unreadable} issues in this sprint are not shown, because GitHub did not show them to you.`}
                </p>
            )}
            {load.unreadableEnded > 0 && (
                <p class="rd-lb-unreadable rd-text-small" role="note">
                    {load.unreadableEnded === 1
                        ? "1 issue from ended sprints is not shown, because GitHub did not show it to you. It may be closed."
                        : `${load.unreadableEnded} issues from ended sprints are not shown, because GitHub did not show them to you. They may be closed.`}
                </p>
            )}
        </>
    );
}

// The load for the current repository, person and attempt. Each change starts a new ticket, and an
// answer stored under an earlier ticket reads as loading.
function useActiveLoad(live: LiveSource, repo: Repo | null, attempt: number): ActiveLoad | null {
    const ticket: object = useMemo(() => ({}), [live.gateway, live.login, repo?.owner, repo?.name, repo?.url, attempt]);
    const [state, setState] = useState<{ ticket: object; load: ActiveLoad } | null>(null);
    useEffect(() => {
        if (!repo) {
            return;
        }
        let active = true;
        void loadActiveSprint(live.gateway, repo, localToday()).then((load: ActiveLoad) => {
            if (active) {
                setState({ ticket, load });
            }
        });
        return () => {
            active = false;
        };
    }, [ticket]);
    return state !== null && state.ticket === ticket ? state.load : null;
}

// A read that follows the list. Null while it loads; `failed` when it could not be read. A new load
// or a new attempt drops the earlier answer. The read waits for its turn, and does not start once
// the page no longer wants it.
function useAfterList<T>(load: ActiveLoad | null, attempt: number, turn: Turn, read: (load: LoadedSprint) => Promise<T | null>): { answer: T | null; failed: boolean } {
    const ticket: object = useMemo(() => ({}), [load, attempt]);
    const [state, setState] = useState<{ ticket: object; answer: T | null } | null>(null);
    useEffect(() => {
        if (!load?.ok) {
            return;
        }
        let active = true;
        turn(async () => {
            if (!active) {
                return;
            }
            const answer: T | null = await read(load);
            if (active) {
                setState({ ticket, answer });
            }
        });
        return () => {
            active = false;
        };
    }, [ticket]);
    const answered: boolean = state !== null && state.ticket === ticket;
    return { answer: answered ? state!.answer : null, failed: answered && state!.answer === null };
}

const AT_ONCE: Turn = (read) => void read();

export interface FollowUps {
    updates: SprintUpdates | null;
    pulls: Pulls;
    // The repositories whose updates the person may not read.
    refused: string[];
    // The updates, or the pull requests, could not be read.
    missing: boolean;
    unread: boolean;
    retryUpdates: () => void;
    retryPulls: () => void;
}

// The updates and the pull requests of one list. Each loads, fails and is tried again alone. The
// single-repository page and each All Projects section read them through here (epic #458, D1).
export function useFollowUps(gateway: GitHubGateway, load: ActiveLoad | null, turn: Turn = AT_ONCE): FollowUps {
    const [updateAttempt, setUpdateAttempt] = useState<number>(0);
    const { answer: updates, failed: missing } = useAfterList(load, updateAttempt, turn, (l) => loadUpdates(gateway, headingsAndIssues(l.issues, l.above), l.today));
    const [pullAttempt, setPullAttempt] = useState<number>(0);
    const { answer: pulls, failed: unread } = useAfterList(load, pullAttempt, turn, (l) => loadPulls(gateway, headingsAndIssues(l.issues, l.above)));
    return {
        updates,
        pulls: unread ? "unread" : pulls,
        refused: load?.ok ? refusedRepos(headingsAndIssues(load.issues, load.above), updates) : [],
        missing,
        unread,
        retryUpdates: () => setUpdateAttempt((n: number) => n + 1),
        retryPulls: () => setPullAttempt((n: number) => n + 1),
    };
}

// What is said above the list about the updates and pull requests.
export function FollowUpNotes({ follow }: { follow: FollowUps }): VNode {
    return (
        <>
            {follow.refused.length > 0 && (
                <p class="rd-lb-unreadable rd-text-small" role="note">
                    {`Updates from ${new Intl.ListFormat("en").format(follow.refused)} are not shown. ${NOT_A_MEMBER}`}
                </p>
            )}
            {follow.missing && (
                <div class="rd-active__missing">
                    <p class="rd-text-small" role="status">
                        The updates are missing, because Raiden could not read them.
                    </p>
                    <button type="button" class="rd-btn" onClick={follow.retryUpdates}>
                        Try again
                    </button>
                </div>
            )}
            {follow.unread && (
                <div class="rd-active__missing">
                    <p class="rd-text-small" role="status">
                        In review may be missing, because Raiden could not read the pull requests.
                    </p>
                    <button type="button" class="rd-btn" onClick={follow.retryPulls}>
                        Try again
                    </button>
                </div>
            )}
        </>
    );
}

// The issues that carry a badge and updates: the listed ones, and the epics that head them from
// outside it (epic #408, D1).
export function headingsAndIssues(issues: LiveIssue[], above: LiveIssue[]): LiveIssue[] {
    const epics: LiveIssue[] = groupByEpic(issues, above).flatMap((group) => (group.epic && !group.listed ? [group.epic] : []));
    return [...issues, ...epics];
}

// The repositories that refused their updates because the person is not a member there (epic #393, D4),
// among the listed issues and their epics (epic #408, D2).
export function refusedRepos(read: LiveIssue[], updates: SprintUpdates | null): string[] {
    return updates ? [...new Set(read.filter((i) => updates.get(i.id) === NOT_SHOWN).map((i) => i.repo))] : [];
}

export function ActiveSprintPage({ live }: { live: LiveSource }): VNode {
    const repo: Repo | null = useRepo();
    const [attempt, setAttempt] = useState<number>(0);
    const load: ActiveLoad | null = useActiveLoad(live, repo, attempt);
    const follow: FollowUps = useFollowUps(live.gateway, load);
    const layout = useIssueLayout();
    // What the issue sheet needs to name an issue's sprint. It never gets the right to edit (D4).
    const sheetData: IssueSprintData | null = useMemo(
        () =>
            load?.ok
                ? {
                      issues: load.issues,
                      assigned: new Map(load.issues.map((i) => [i.id, load.placed.get(i.id)!.id])),
                      sync: load.sync,
                      mayEdit: false,
                      onMoved: () => undefined,
                  }
                : null,
        [load],
    );
    useEffect(() => {
        layout?.sprintData(sheetData);
        return () => layout?.sprintData(null);
    }, [layout?.sprintData, sheetData]);

    const title: string = load?.ok && load.sprint ? sprintTitle(load.sprint) : "Active Sprint";
    return (
        <section class="rd-page rd-active" aria-labelledby="rd-page-active">
            <Eyebrow name="Active Sprint" />
            <h1 class="rd-text-view-title" id="rd-page-active">
                {title}
            </h1>
            {load === null ? (
                <p class="rd-page__placeholder" role="status">
                    Loading the sprint from GitHub…
                </p>
            ) : !load.ok && load.cause === "not-a-member" ? (
                <p class="rd-page__placeholder" role="status">
                    {NOT_A_MEMBER}
                </p>
            ) : !load.ok ? (
                <>
                    <p class="rd-page__placeholder" role="status">
                        {CAUSES[load.cause]}
                    </p>
                    <button type="button" class="rd-btn rd-lb-retry" onClick={() => setAttempt((n: number) => n + 1)}>
                        Try again
                    </button>
                </>
            ) : (
                <>
                    <SprintNotes load={load} />
                    <FollowUpNotes follow={follow} />
                    {load.issues.length > 0 ? (
                        <ActiveList issues={load.issues} above={load.above} carried={carriedFrom(load.issues, load.placed, load.today)} updates={follow.updates} pulls={follow.pulls} current={repo} />
                    ) : (
                        load.sprint && <p class="rd-page__placeholder">{NO_ISSUES}</p>
                    )}
                </>
            )}
        </section>
    );
}
