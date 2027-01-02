// Active Sprint while All Projects is chosen (epic #458, stories #459 and #460): one section for each
// project, each holding what the reading repository's own page lists. The sections show together once
// every project has answered. Their updates and pull requests follow, at most four sections at once
// from the top, and each can fail and be tried again in its own section. The page only reads and keeps
// nothing for the next visit (D5).
import type { VNode } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";
import { carriedFrom } from "./activegroups.ts";
import { ActiveList } from "./activelist.tsx";
import { FollowUpNotes, NO_ISSUES, SprintNotes, sprintTitle, useFollowUps, type FollowUps, type LoadedSprint } from "./activesprint.tsx";
import { defaultActiveReads, loadActiveProjects, type ActiveReads, type ProjectSection } from "./allprojectsactive.ts";
import { findRepositories, LOAD_LIMIT } from "./allprojectsload.ts";
import { Eyebrow } from "./eyebrow.tsx";
import type { GitHubGateway } from "./gateway.ts";
import { NOT_A_MEMBER } from "./notmember.ts";
import { localToday } from "./progress.ts";
import type { Repo } from "./repo.tsx";
import { sectionTurns, type Turn, type TurnOf } from "./sectionturns.ts";

type State = { status: "waiting" } | { status: "failed" } | { status: "ready"; sections: ProjectSection[]; turnOf: TurnOf };

const WAITING: State = { status: "waiting" };

interface PageProps {
    gateway?: GitHubGateway;
    login?: string;
    reachable?: Repo[];
    complete?: boolean;
    // The per-repository reads. Only a test passes its own.
    reads?: ActiveReads;
}

// Each person and list of repositories starts a new ticket. An answer stored under an earlier one
// reads as waiting, and its load starts no further reads (D5).
function useSprintSections(gateway: GitHubGateway | undefined, login: string | undefined, reachable: Repo[], complete: boolean, reads: ActiveReads): State {
    const listKey: string = JSON.stringify(reachable.map((r) => `${r.owner}/${r.name}`));
    const ticket: object = useMemo(() => ({}), [gateway, login, complete, listKey]);
    const [held, setHeld] = useState<{ ticket: object; state: State } | null>(null);
    useEffect(() => {
        if (!gateway || !login || !complete) {
            return;
        }
        let active: boolean = true;
        void (async () => {
            const found = await findRepositories(gateway, reachable);
            if (!active) {
                return;
            }
            if (!found.ok) {
                setHeld({ ticket, state: { status: "failed" } });
                return;
            }
            const { sections } = await loadActiveProjects(gateway, found.repos, localToday(), reads, () => active);
            if (active) {
                setHeld({ ticket, state: { status: "ready", sections, turnOf: sectionTurns(LOAD_LIMIT) } });
            }
        })();
        return () => {
            active = false;
        };
    }, [ticket]);
    return held !== null && held.ticket === ticket ? held.state : WAITING;
}

function SectionList({ gateway, repo, load, turn }: { gateway: GitHubGateway; repo: Repo; load: LoadedSprint; turn: Turn }): VNode {
    const follow: FollowUps = useFollowUps(gateway, load, turn);
    return (
        <>
            <SprintNotes load={load} />
            <FollowUpNotes follow={follow} />
            {load.issues.length > 0 ? (
                <ActiveList issues={load.issues} above={load.above} carried={carriedFrom(load.issues, load.placed, load.today)} updates={follow.updates} pulls={follow.pulls} current={repo} heading="h3" />
            ) : (
                load.sprint && <p class="rd-page__placeholder">{NO_ISSUES}</p>
            )}
        </>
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
    const state: State = useSprintSections(gateway, login, reachable, complete, reads);
    return (
        <section class="rd-page rd-active" data-page="all-projects-sprint" aria-labelledby="rd-page-all-sprint">
            <Eyebrow name="Active Sprint" />
            <h1 class="rd-text-view-title" id="rd-page-all-sprint">All Projects</h1>
            {state.status === "waiting" && <p class="rd-page__placeholder" role="status">Loading the sprints from GitHub…</p>}
            {state.status === "failed" && <p class="rd-page__placeholder" role="alert">Raiden could not look for your repositories.</p>}
            {state.status === "ready" && state.sections.map((section: ProjectSection) => <Section key={section.key} gateway={gateway!} section={section} turn={state.turnOf(section.key)} />)}
        </section>
    );
}
