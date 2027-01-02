// Active Sprint while All Projects is chosen (epic #458, stories #459, #460 and #462): one section for each
// project, each holding what the reading repository's own page lists. The sections show together once
// every project has answered. Their updates and pull requests follow, at most four sections at once
// from the top, and each can fail and be tried again in its own section. Until the sections show, the
// page counts the repositories that have loaded. It names the ones that failed, and its Try again adds
// to the page what they then give (story #461, D6). The page only reads and keeps nothing for the next
// visit (D5). An issue opens in the issue sheet with its section's repository and sprint data (D7).
import type { VNode } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { carriedFrom } from "./activegroups.ts";
import { ActiveList } from "./activelist.tsx";
import { FollowUpNotes, NO_ISSUES, SprintNotes, sprintSheetData, sprintTitle, useFollowUps, type FollowUps, type LoadedSprint } from "./activesprint.tsx";
import { activeMemory, defaultActiveReads, loadActiveProjects, type ActiveMemory, type ActiveProjects, type ActiveReads, type ProjectSection } from "./allprojectsactive.ts";
import { findRepositories, LOAD_LIMIT } from "./allprojectsload.ts";
import { FailedNote, LoadCount, NO_SPRINTS_MESSAGE, SearchFailed } from "./allprojectspage.tsx";
import { Eyebrow } from "./eyebrow.tsx";
import type { GitHubGateway } from "./gateway.ts";
import { SheetScope, type IssueSprintData } from "./issuesheet.tsx";
import { NOT_A_MEMBER } from "./notmember.ts";
import { localToday } from "./progress.ts";
import { WithRepo, type Repo } from "./repo.tsx";
import { sectionTurns, type Turn, type TurnOf } from "./sectionturns.ts";

type State =
    | { status: "waiting" }
    | { status: "failed" }
    | { status: "loading"; loaded: number; total: number }
    | { status: "ready"; sections: ProjectSection[]; failed: Repo[]; retrying: boolean; turnOf: TurnOf };

const WAITING: State = { status: "waiting" };

interface PageProps {
    gateway?: GitHubGateway;
    login?: string;
    reachable?: Repo[];
    complete?: boolean;
    // The per-repository reads. Only a test passes its own.
    reads?: ActiveReads;
}

interface SprintSections {
    state: State;
    // Searches again after a failed search.
    retryAll: () => void;
    // Reloads only the repositories that failed.
    retryFailed: () => void;
}

// Each person, list of repositories and search starts a new ticket. An answer stored under an earlier
// one reads as waiting, and its load, or its Try again, starts no further reads (D5).
function useSprintSections(gateway: GitHubGateway | undefined, login: string | undefined, reachable: Repo[], complete: boolean, reads: ActiveReads): SprintSections {
    const listKey: string = JSON.stringify(reachable.map((r) => `${r.owner}/${r.name}`));
    const [attempt, setAttempt] = useState<number>(0);
    const ticket: object = useMemo(() => ({}), [gateway, login, complete, listKey, attempt]);
    const [held, setHeld] = useState<{ ticket: object; state: State } | null>(null);
    // The ticket the page is on, or null once the page is left.
    const current = useRef<object | null>(null);
    // Retries the ticket's failed repositories. Set once its first load has answered.
    const retry = useRef<() => void>(() => {});
    useEffect(() => {
        current.current = ticket;
        retry.current = () => {};
        const alive = (): boolean => current.current === ticket;
        const show = (state: State): void => {
            if (alive()) {
                setHeld({ ticket, state });
            }
        };
        if (gateway && login && complete) {
            void (async () => {
                const found = await findRepositories(gateway, reachable);
                if (!alive()) {
                    return;
                }
                if (!found.ok) {
                    show({ status: "failed" });
                    return;
                }
                const memory: ActiveMemory = activeMemory();
                const turnOf: TurnOf = sectionTurns(LOAD_LIMIT);
                const ready = ({ sections, failed }: ActiveProjects, retrying: boolean = false): void =>
                    show({ status: "ready", sections, failed, retrying, turnOf });
                const load = async (repos: Repo[], onProgress?: (loaded: number, total: number) => void): Promise<void> => {
                    const out: ActiveProjects = await loadActiveProjects(gateway, repos, localToday(), reads, alive, memory, onProgress);
                    let running: boolean = false;
                    retry.current = () => {
                        if (running || out.failed.length === 0) {
                            return;
                        }
                        running = true;
                        ready(out, true);
                        void load(out.failed);
                    };
                    ready(out);
                };
                await load(found.repos, (loaded, total) => show({ status: "loading", loaded, total }));
            })();
        }
        return () => {
            current.current = null;
        };
    }, [ticket]);
    return {
        state: held !== null && held.ticket === ticket ? held.state : WAITING,
        retryAll: () => setAttempt((n: number) => n + 1),
        retryFailed: () => retry.current(),
    };
}

function SectionList({ gateway, repo, load, turn }: { gateway: GitHubGateway; repo: Repo; load: LoadedSprint; turn: Turn }): VNode {
    const follow: FollowUps = useFollowUps(gateway, load, turn);
    const sheetData: IssueSprintData = useMemo(() => sprintSheetData(load), [load]);
    // The links, and a sheet opened from them, see the reading repository as the current one and this
    // section's sprint data (D7).
    return (
        <WithRepo repo={repo}>
            <SheetScope repo={repo} sprintData={sheetData}>
                <SprintNotes load={load} />
                <FollowUpNotes follow={follow} />
                {load.issues.length > 0 ? (
                    <ActiveList issues={load.issues} above={load.above} carried={carriedFrom(load.issues, load.placed, load.today)} updates={follow.updates} pulls={follow.pulls} current={repo} heading="h3" />
                ) : (
                    load.sprint && <p class="rd-page__placeholder">{NO_ISSUES}</p>
                )}
            </SheetScope>
        </WithRepo>
    );
}

function Section({ gateway, section, turn }: { gateway: GitHubGateway; section: ProjectSection; turn: Turn }): VNode {
    const content = section.content;
    return (
        <section class="rd-all-sprint" aria-label={section.name}>
            <h2 class="rd-all-sprint__head rd-text-axis">
                <span>{section.name}</span>
                {content?.load.sprint && <> <span class="rd-all-sprint__sprint">{sprintTitle(content.load.sprint)}</span></>}
            </h2>
            {content ? (
                <SectionList gateway={gateway} repo={content.repo} load={content.load} turn={turn} />
            ) : (
                <p class="rd-page__placeholder">{NOT_A_MEMBER}</p>
            )}
        </section>
    );
}

export function AllProjectsSprintPage({ gateway, login, reachable = [], complete = false, reads = defaultActiveReads }: PageProps): VNode {
    const { state, retryAll, retryFailed } = useSprintSections(gateway, login, reachable, complete, reads);
    return (
        <section class="rd-page rd-active" data-page="all-projects-sprint" aria-labelledby="rd-page-all-sprint">
            <Eyebrow name="Active Sprint" />
            <h1 class="rd-text-view-title" id="rd-page-all-sprint">All Projects</h1>
            {state.status === "waiting" && <p class="rd-page__placeholder" role="status">Loading the sprints from GitHub…</p>}
            {state.status === "failed" && <SearchFailed onRetry={retryAll} />}
            {state.status === "loading" && <LoadCount loaded={state.loaded} total={state.total} />}
            {state.status === "ready" && (
                <>
                    <FailedNote failed={state.failed} retrying={state.retrying} onRetry={retryFailed} />
                    {state.sections.length === 0 && state.failed.length === 0 && <p class="rd-groom-note" role="note">{NO_SPRINTS_MESSAGE}</p>}
                    {state.sections.map((section: ProjectSection) => <Section key={section.key} gateway={gateway!} section={section} turn={state.turnOf(section.key)} />)}
                </>
            )}
        </section>
    );
}
