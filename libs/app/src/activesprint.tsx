// The Active Sprint page (epic #363, stories #384 and #385). It reads everything again each time it opens, on
// Try again and when the repository changes, keeps the answer in page memory only and writes
// nothing (D1). The list shows as soon as it is complete; the updates load after it and can fail and
// be tried again alone. An issue opens in the issue sheet, which offers no sprint change here (D4).
import type { VNode } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";
import { ActiveList, shortDate } from "./activelist.tsx";
import { Eyebrow } from "./eyebrow.tsx";
import { useIssueLayout, type IssueSprintData } from "./issuesheet.tsx";
import { MESSAGES, type LiveSource, type LoadCause } from "./livebacklog.tsx";
import { localToday } from "./progress.ts";
import { useRepo, type Repo } from "./repo.tsx";
import { loadActiveSprint, type ActiveLoad } from "./sprintread.ts";
import { loadUpdates, type IssueUpdates } from "./updatesread.ts";

const CAUSES: Record<LoadCause, string> = {
    ...MESSAGES,
    "signed-out": "You are signed out of GitHub. Sign in to see the sprint.",
    "backend-unavailable": "Raiden's backend is not available, so the sprint could not load.",
    other: "The sprint's issues could not load.",
};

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

// The listed issues' updates, read after the list. Null while they load; `missing` when they could
// not be read. A new load or a new attempt drops the earlier answer.
function useUpdates(live: LiveSource, load: ActiveLoad | null, attempt: number): { updates: Map<string, IssueUpdates> | null; missing: boolean } {
    const ticket: object = useMemo(() => ({}), [load, attempt]);
    const [state, setState] = useState<{ ticket: object; updates: Map<string, IssueUpdates> | null } | null>(null);
    useEffect(() => {
        if (!load?.ok) {
            return;
        }
        let active = true;
        void loadUpdates(live.gateway, load.issues, load.today).then((updates) => {
            if (active) {
                setState({ ticket, updates });
            }
        });
        return () => {
            active = false;
        };
    }, [ticket]);
    const answered: boolean = state !== null && state.ticket === ticket;
    return { updates: answered ? state!.updates : null, missing: answered && state!.updates === null };
}

export function ActiveSprintPage({ live }: { live: LiveSource }): VNode {
    const repo: Repo | null = useRepo();
    const [attempt, setAttempt] = useState<number>(0);
    const load: ActiveLoad | null = useActiveLoad(live, repo, attempt);
    const [updateAttempt, setUpdateAttempt] = useState<number>(0);
    const { updates, missing } = useUpdates(live, load, updateAttempt);
    const layout = useIssueLayout();
    // What the issue sheet needs to name an issue's sprint. It never gets the right to edit (D4).
    const sheetData: IssueSprintData | null = useMemo(
        () =>
            load?.ok
                ? {
                      issues: load.issues,
                      assigned: new Map(load.issues.map((i) => [i.id, load.sprint!.id])),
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

    const title: string = load?.ok && load.sprint ? `${load.sprint.name} · ${shortDate(load.sprint.start)} – ${shortDate(load.sprint.end)}` : "Active Sprint";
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
            ) : !load.ok ? (
                <>
                    <p class="rd-page__placeholder" role="status">
                        {CAUSES[load.cause]}
                    </p>
                    <button type="button" class="rd-btn rd-lb-retry" onClick={() => setAttempt((n: number) => n + 1)}>
                        Try again
                    </button>
                </>
            ) : !load.sprint ? (
                <p class="rd-page__placeholder" role="status">
                    {`There is no current sprint. ${load.next ? `The next sprint, ${load.next.name}, starts ${shortDate(load.next.start)}.` : "No next sprint is planned."}`}
                </p>
            ) : (
                <>
                    {load.unreadable > 0 && (
                        <p class="rd-lb-unreadable rd-text-small" role="note">
                            {load.unreadable === 1
                                ? "1 issue in this sprint is not shown, because GitHub did not show it to you."
                                : `${load.unreadable} issues in this sprint are not shown, because GitHub did not show them to you.`}
                        </p>
                    )}
                    {missing && (
                        <div class="rd-active__missing">
                            <p class="rd-text-small" role="status">
                                The updates are missing, because Raiden could not read them.
                            </p>
                            <button type="button" class="rd-btn" onClick={() => setUpdateAttempt((n: number) => n + 1)}>
                                Try again
                            </button>
                        </div>
                    )}
                    {load.issues.length === 0 ? (
                        <p class="rd-page__placeholder">No issues to show in this sprint.</p>
                    ) : (
                        <ActiveList issues={load.issues} above={load.above} updates={updates} current={repo} />
                    )}
                </>
            )}
        </section>
    );
}
