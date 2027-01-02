// @vitest-environment jsdom
// The issue sheet opened from a section of Active Sprint under All Projects (epic #458, story #462):
// the section decides the repository and the sprint data of its links and of the sheet. The property
// tests build worlds from a fixed seed, so a failure repeats.
import { act } from "preact/test-utils";
import { render } from "preact";
import type { VNode } from "preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { ActiveSprintPage } from "./activesprint.tsx";
import { AllProjectsSprintPage } from "./allprojectssprint.tsx";
import { RECORDS_PATH } from "./allprojectsload.ts";
import { GatewayContext, type GitHubGateway } from "./gateway.ts";
import { IssueSheetProvider } from "./issuesheet.tsx";
import { createRepoStore, RepoContext, type Repo } from "./repo.tsx";
import { fakeSprintGitHub, issueId, PROJECT, type FakeIssue, type FakeSprintGitHub, type FakeWorld } from "./testing/fakesprint.ts";

const repo = (full: string): Repo => {
    const [owner, name] = full.split("/") as [string, string];
    return { owner, name, url: `https://github.com/${full}` };
};

type Random = (below: number) => number;
function seeded(seed: number): Random {
    let state: number = seed * 2654435761;
    return (below: number): number => {
        state = (Math.imul(state ^ (state >>> 15), 2246822519) + 374761393) >>> 0;
        return state % below;
    };
}

let root: HTMLElement;
beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 20, 12, 0, 0));
    root = document.createElement("div");
    document.body.appendChild(root);
});
afterEach(() => {
    render(null, root);
    root.remove();
    localStorage.clear();
    vi.useRealTimers();
});
const settle = async (): Promise<void> => {
    for (let i = 0; i < 12; i++) {
        await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
    }
};

interface SprintDef {
    id: string;
    name: string;
    start: string;
    end: string;
}

// One repository's project, with its own sprints and saved assignments. With `backlog`, a GitHub
// project supplies its backlog, so it can list another repository's issue.
interface Project {
    repo: string;
    backlog?: boolean;
    sprints: SprintDef[];
    // Issue number to sprint id.
    assigned: Map<number, string>;
}

interface Related {
    repo: string;
    num: number;
}

// Several projects over one set of issues. An issue can be assigned by more than one project, and the
// sheet's sub-issue read of an issue answers what `children` holds for it.
interface World {
    projects: Project[];
    issues: FakeIssue[];
    children: Map<string, Related[]>;
}

const key = (r: Related): string => `${r.repo}#${r.num}`;
const named = (project: string, at: string): string => `${project.split("/")[1]!} ${at}`;

function sprintsOf(project: string): SprintDef[] {
    const id = (at: number): string => `R_${project.split("/")[1]!}_${at}`;
    return [
        { id: id(1), name: named(project, "current"), start: "2026-11-16", end: "2026-11-29" },
        { id: id(2), name: named(project, "ended"), start: "2026-11-02", end: "2026-11-15" },
    ];
}

function randomWorld(seed: number): World {
    const random: Random = seeded(seed);
    const names: string[] = ["acme/alpha", "acme/beta", "acme/gamma"].slice(0, 2 + random(2));
    const issues: FakeIssue[] = [];
    const projects: Project[] = names.map((name, p) => {
        const sprints: SprintDef[] = sprintsOf(name);
        const assigned: Map<number, string> = new Map();
        for (let at = 1; at <= 2 + random(3); at++) {
            const number: number = p * 10 + at;
            issues.push({ number, repo: name });
            // The first two are one current and one carried over.
            assigned.set(number, sprints[at <= 2 ? at - 1 : random(2)]!.id);
        }
        return { repo: name, sprints, assigned };
    });
    // The first project's first issue is also listed by the second, in the second's ended sprint.
    projects[1]!.backlog = true;
    projects[1]!.assigned.set(1, projects[1]!.sprints[1]!.id);
    const all: Related[] = issues.map((i) => ({ repo: i.repo!, num: i.number }));
    const children: Map<string, Related[]> = new Map(
        all.map((issue) => [key(issue), all.filter((o) => key(o) !== key(issue) && random(2) === 0)]),
    );
    return { projects, issues, children };
}

function gatewayOf(world: World): GitHubGateway {
    const ok = (body: unknown): GitHubResult => ({ ok: true, status: 200, body });
    const fake: FakeSprintGitHub = fakeSprintGitHub({
        sprints: [],
        issues: world.issues,
        fail: (request: GitHubRequest, operation: string) => {
            if (operation === "sync") {
                const body = request.body as { owner: string; name: string };
                const project: Project = world.projects.find((p) => p.repo === `${body.owner}/${body.name}`)!;
                return ok({
                    source: null,
                    backlogProject: project.backlog ? PROJECT : null,
                    onRaiden: false,
                    sprints: project.sprints.map((s) => ({ ...s, origin: "raiden" })),
                    milestones: [],
                    assignments: [...project.assigned].map(([issue, sprint]) => ({ issue: issueId(issue), sprint })),
                });
            }
            // Each section is headed by its repository's name, with or without a backlog project.
            if (operation === "ProjectTitle") {
                return ok({ data: { node: { title: world.projects.find((p) => p.backlog)!.repo } } });
            }
            const subs: RegExpMatchArray | null = request.path.match(/^\/repos\/([^/]+\/[^/]+)\/issues\/(\d+)\/sub_issues$/);
            if (subs) {
                return ok((world.children.get(`${subs[1]}#${subs[2]}`) ?? []).map((c) => ({
                    node_id: issueId(c.num), number: c.num, title: `Issue ${c.num}`, state: "open",
                    html_url: `https://github.com/${c.repo}/issues/${c.num}`, repository_url: `https://api.github.com/repos/${c.repo}`,
                })));
            }
            return undefined;
        },
    } satisfies FakeWorld);
    return {
        async request(request: GitHubRequest): Promise<GitHubResult> {
            if (request.path === RECORDS_PATH) {
                return ok({ repositories: world.projects.map((p) => ({ owner: repo(p.repo).owner, name: repo(p.repo).name })) });
            }
            return fake.request(request);
        },
    };
}

function Shelled({ gateway, children }: { gateway: GitHubGateway; children: VNode }): VNode {
    return (
        <GatewayContext.Provider value={gateway}>
            <IssueSheetProvider person="ada">{children}</IssueSheetProvider>
        </GatewayContext.Provider>
    );
}

async function showSections(world: World): Promise<void> {
    const gateway: GitHubGateway = gatewayOf(world);
    await act(async () => {
        render(
            <Shelled gateway={gateway}>
                <AllProjectsSprintPage gateway={gateway} login="ada" reachable={world.projects.map((p) => repo(p.repo))} complete />
            </Shelled>,
            root,
        );
    });
    await settle();
}

async function showOwnPage(world: World, name: string): Promise<void> {
    const gateway: GitHubGateway = gatewayOf(world);
    await act(async () => {
        render(
            <RepoContext.Provider value={createRepoStore(repo(name))}>
                <Shelled gateway={gateway}>
                    <ActiveSprintPage live={{ gateway, login: "ada" }} />
                </Shelled>
            </RepoContext.Provider>,
            root,
        );
    });
    await settle();
}

// The section of one project: each is headed by its repository's name.
const section = (name: string): HTMLElement => [...root.querySelectorAll<HTMLElement>(".rd-all-sprint")].find((s) => s.getAttribute("aria-label") === name)!;
const rowLink = (within: Element, num: number): HTMLAnchorElement => within.querySelector<HTMLAnchorElement>(`.rd-lb-row[data-num="${num}"] a.rd-ref`)!;
const sheet = (): HTMLElement | null => root.querySelector<HTMLElement>(".rd-issue-sheet");

// True when the click was left to the browser.
async function press(target: Element, init: MouseEventInit = {}): Promise<boolean> {
    let left: boolean = false;
    act(() => {
        left = target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init }));
    });
    await settle();
    return left;
}

const button = (label: string): HTMLButtonElement => [...sheet()!.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent ?? "").startsWith(label))!;
const sprintFact = (): string => [...sheet()!.querySelectorAll("dt")].find((dt) => dt.textContent === "Sprint")!.nextElementSibling!.textContent!;
const controls = (): string[] => [...sheet()!.querySelectorAll('button:not([role="tab"]), input, select, textarea')].map((b) => b.getAttribute("aria-label") ?? b.textContent!);
const children = (): HTMLAnchorElement[] => [...sheet()!.querySelectorAll<HTMLAnchorElement>(".rd-issue-sheet__children a.rd-ref")];
// What the sheet says of the shown issue: its reference, its sprint and its related issues' references.
const shows = (): string[] => [sheet()!.querySelector(".rd-issue-sheet__link")!.getAttribute("aria-label")!, sprintFact(), ...children().map((a) => a.textContent!)];

const sprintNameOf = (project: Project, num: number): string => project.sprints.find((s) => s.id === project.assigned.get(num))!.name;

describe("an issue in a section", { timeout: 60_000 }, () => {
    it("opens over the page with the sprint it has in that section, current or ended, and no control to change it (property, 462:AC1, 458:G20)", async () => {
        const seen: Set<string> = new Set();
        for (let seed = 1; seed <= 12; seed++) {
            const world: World = randomWorld(seed);
            await showSections(world);
            for (const project of world.projects) {
                for (const num of project.assigned.keys()) {
                    await press(rowLink(section(project.repo), num));
                    const sprint: string = sprintNameOf(project, num);
                    expect(sprintFact(), `seed ${seed} ${project.repo} #${num}`).toBe(sprint);
                    expect(sheet()!.classList.contains("rd-issue-sheet--column")).toBe(false);
                    expect(controls(), `seed ${seed} ${project.repo} #${num}`).toEqual(["Close issue"]);
                    seen.add(sprint.split(" ")[1]!);
                }
            }
            expect(section(world.projects[0]!.repo)).toBeDefined();
            render(null, root);
        }
        expect([...seen].sort()).toEqual(["current", "ended"]);
    });

    it("names a different sprint for one issue that two projects list, by the section it is opened from (462:AC1, 458:G20)", async () => {
        const world: World = randomWorld(1);
        await showSections(world);
        await press(rowLink(section("acme/alpha"), 1));
        expect(sprintFact()).toBe("alpha current");
        await press(rowLink(section("acme/beta"), 1));
        expect(sprintFact()).toBe("beta ended");
    });

    it("opens on GitHub in its own repository with Ctrl+Click, from any section (property, 462:AC2, 458:G21)", async () => {
        for (let seed = 1; seed <= 12; seed++) {
            const world: World = randomWorld(seed);
            await showSections(world);
            for (const project of world.projects) {
                for (const num of project.assigned.keys()) {
                    const own: string = world.issues.find((i) => i.number === num)!.repo!;
                    const link: HTMLAnchorElement = rowLink(section(project.repo), num);
                    expect(link.getAttribute("href"), `seed ${seed}`).toBe(`https://github.com/${own}/issues/${num}`);
                    // Ctrl+Click is left to the browser, which follows the link.
                    expect(await press(link, { ctrlKey: true }), `seed ${seed}`).toBe(true);
                    expect(sheet()).toBeNull();
                }
            }
            render(null, root);
        }
    });

    it("keeps the first issue's sprint and the own page's references through related issues and Back (property, 462:AC3, 458:G22)", async () => {
        for (let seed = 1; seed <= 12; seed++) {
            const world: World = randomWorld(seed);
            const random: Random = seeded(seed + 500);
            const project: Project = world.projects[random(world.projects.length)]!;
            const numbers: number[] = [...project.assigned.keys()];
            const first: number = numbers[random(numbers.length)]!;
            const steps: number[] = Array.from({ length: 1 + random(3) }, () => random(100));
            // The walk: open, follow related issues, then go all the way back.
            const walk = async (within: Element): Promise<string[][]> => {
                const said: string[][] = [];
                await press(rowLink(within, first));
                said.push(shows());
                let moved: number = 0;
                for (const step of steps) {
                    const related: HTMLAnchorElement[] = children();
                    if (related.length === 0) {
                        break;
                    }
                    await press(related[step % related.length]!);
                    said.push(shows());
                    moved++;
                }
                for (; moved > 0; moved--) {
                    await press(button("Back to"));
                    said.push(shows());
                }
                return said;
            };
            await showOwnPage(world, project.repo);
            const own: string[][] = await walk(root.querySelector(".rd-active")!);
            render(null, root);
            await showSections(world);
            const here: string[][] = await walk(section(project.repo));
            expect(here, `seed ${seed}`).toEqual(own);
            expect(here[here.length - 1], `seed ${seed}`).toEqual(here[0]);
            expect(here[0]![1], `seed ${seed}`).toBe(sprintNameOf(project, first));
            render(null, root);
        }
    });
});
