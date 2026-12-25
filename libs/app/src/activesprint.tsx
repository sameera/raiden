// The Active Sprint page (epic #363, story #384). It reads everything again each time it opens, on
// Try again and when the repository changes, keeps the answer in page memory only and writes
// nothing (D1). An issue opens in the issue sheet, which offers no sprint change here (D4).
import type { VNode } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";
import { Eyebrow } from "./eyebrow.tsx";
import { useIssueLayout, type IssueSprintData } from "./issuesheet.tsx";
import { LiveRef, MESSAGES, type LiveSource, type LoadCause } from "./livebacklog.tsx";
import { localToday } from "./progress.ts";
import { useRepo, type Repo } from "./repo.tsx";
import { loadActiveSprint, type ActiveLoad } from "./sprintread.ts";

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

// A calendar date as "Dec 4".
function shortDate(date: string): string {
    return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

export function ActiveSprintPage({ live }: { live: LiveSource }): VNode {
    const repo: Repo | null = useRepo();
    const [attempt, setAttempt] = useState<number>(0);
    const load: ActiveLoad | null = useActiveLoad(live, repo, attempt);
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
                    {load.issues.length === 0 ? (
                        <p class="rd-page__placeholder">No issues to show in this sprint.</p>
                    ) : (
                        <ul class="rd-lb-list">
                            {load.issues.map((issue) => (
                                <li class="rd-bl-row rd-lb-row" key={issue.id} data-num={issue.number}>
                                    <LiveRef issue={issue} current={repo} closed={issue.state === "CLOSED"} />
                                </li>
                            ))}
                        </ul>
                    )}
                </>
            )}
        </section>
    );
}
