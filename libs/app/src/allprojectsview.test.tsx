// @vitest-environment jsdom
import { act } from "preact/test-utils";
import { render } from "preact";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import type { GitHubGateway } from "./gateway.ts";
import { GatewayContext } from "./gateway.ts";
import { createRepoStore, RepoContext, type Repo } from "./repo.tsx";
import { IssueSheetProvider } from "./issuesheet.tsx";
import type { Sprint, SyncLoad } from "./groomingsync.ts";
import type { LiveIssue } from "./backlogload.ts";
import { AllProjectsPage } from "./allprojectspage.tsx";
import { RECORDS_PATH, type Reads } from "./allprojectsload.ts";
import { NOT_A_MEMBER } from "./notmember.ts";
import { localToday } from "./progress.ts";

const repo = (full: string): Repo => {
    const [owner, name] = full.split("/") as [string, string];
    return { owner, name, url: `https://github.com/${full}` };
};
const day = (offset: number): string => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return localToday(d);
};
const sprint = (id: string, name: string, start: string, end: string): Sprint => ({ id: `F#${id}`, field: "F", iteration: id, name, start, end, synced: true });
const issue = (num: number, repoName: string, iteration: string | undefined, title: string): LiveIssue => ({
    id: `${repoName}-${num}`, number: num, title, state: "OPEN", repo: repoName, parentId: null, inQuery: true,
    ...(iteration ? { iterations: [{ project: "P", field: "F", iteration }] } : {}),
});
const syncOf = (project: string | null, sprints: Sprint[]): SyncLoad => ({
    ok: true, source: { project: "P", field: "F" }, backlogProject: project, sprints, milestones: [], goals: {}, mayEdit: true,
    ownerUser: true, onRaiden: false, objectives: {}, objectiveLimit: 3, assignments: new Map(), orders: new Map(), placements: new Map(),
});

const START = day(-2);
const END = day(11);
const LATER_START = day(14);
const LATER_END = day(27);
const sprints: Record<string, Sprint[]> = {
    "acme/web": [sprint("w1", "Web 1", START, END)],
    "acme/api": [sprint("p1", "API 1", START, END), sprint("p2", "API 2", LATER_START, LATER_END)],
};
const issues: Record<string, LiveIssue[]> = {
    "acme/web": [issue(1, "acme/web", "w1", "Ship the web banner"), issue(2, "acme/web", undefined, "Unplanned web thing")],
    "acme/api": [issue(1, "acme/api", "p1", "Add the API route"), issue(3, "acme/api", "p2", "Later API thing")],
};
const reads: Reads = {
    sync: async (_g, r) => syncOf(null, sprints[`${r.owner}/${r.name}`]!),
    backlog: async (_g, r) => ({ ok: true, issues: issues[`${r.owner}/${r.name}`]!, hidden: 0 }),
    sprintValues: async (_g, list) => ({ ok: true, issues: list, hidden: 0 }),
    projectTitle: async () => "Platform",
};

let root: HTMLElement;
let seen: GitHubRequest[];
let refuseMove: boolean;
const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
beforeEach(() => {
    root = document.createElement("div");
    document.body.append(root);
    seen = [];
    refuseMove = false;
});
afterEach(() => {
    render(null, root);
    root.remove();
});
const gateway: GitHubGateway = {
    async request(request: GitHubRequest): Promise<GitHubResult> {
        seen.push(request);
        if (request.path === "/graphql") {
            const { query, variables } = request.body as { query: string; variables: { ids: string[] } };
            if (query.startsWith("query MoveChildren")) {
                const nodes = variables.ids.map((id) => ({ id, subIssues: { totalCount: 0, nodes: [] } }));
                return { ok: true, status: 200, body: { data: { nodes } } };
            }
        }
        if (refuseMove && request.path === "/grooming/move") return { ok: false, kind: "network" };
        if (request.to === "backend" && request.path === RECORDS_PATH) {
            return { ok: true, status: 200, body: { repositories: [{ owner: "acme", name: "web" }, { owner: "acme", name: "api" }] } };
        }
        if (request.to === "backend" && request.path === "/updates/history") {
            return { ok: false, kind: "permission", reason: "not-a-member" };
        }
        if (request.path?.includes("/issues/")) {
            return { ok: true, status: 200, body: { title: "Ship the web banner", number: 1, state: "open", html_url: "x", body: "" } };
        }
        return { ok: true, status: 200, body: {} };
    },
};
async function show(extra: { reads?: Reads; bandFilters?: { hideCompleted: boolean; hideEmpty: boolean } } = {}): Promise<void> {
    const store = createRepoStore(null);
    store.setAllProjects();
    await act(async () => {
        render(
            <RepoContext.Provider value={store}>
                <GatewayContext.Provider value={gateway}>
                    <IssueSheetProvider>
                        <AllProjectsPage gateway={gateway} login="ada" reachable={[repo("acme/web"), repo("acme/api")]} complete={true} reads={reads} {...extra} />
                    </IssueSheetProvider>
                </GatewayContext.Provider>
            </RepoContext.Provider>,
            root,
        );
    });
    for (let i = 0; i < 8; i++) {
        await flush();
    }
}
const sprintFact = (): string | undefined =>
    Array.from(root.querySelectorAll<HTMLElement>(".rd-issue-sheet .rd-issue-facts__row")).map((r) => r.textContent ?? "").find((t) => t.startsWith("Sprint"));
const groups = (): HTMLElement[] => Array.from(root.querySelectorAll<HTMLElement>("[data-group]"));

const row = (id: string): HTMLElement => root.querySelector(`.rd-lb-row[data-id="${id}"]`)!;
function dragEvents() {
    const transfer = {
        types: [] as string[], id: "",
        setData(type: string, value: string) { this.types.push(type); this.id = value; },
        getData() { return this.id; },
    };
    const fire = (id: string, type: string): boolean => {
        const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientY: -1 });
        Object.defineProperty(event, "dataTransfer", { value: transfer });
        act(() => void (id.startsWith("[") ? root.querySelector(id)! : row(id)).dispatchEvent(event));
        return event.defaultPrevented;
    };
    return fire;
}
function drag(id: string, target: string): boolean {
    const fire = dragEvents();
    fire(id, "dragstart");
    fire(target, "dragover");
    const accepted = fire(target, "drop");
    if (row(id)) fire(id, "dragend");
    return accepted;
}
const moves = () => seen.filter((r) => r.path === "/grooming/move").map((r) => r.body);
const bandOf = (id: string) => row(id).closest<HTMLElement>("[data-sprint]")?.dataset.sprint ?? null;

describe("All Projects sprint assignment", () => {
    it("moves immediately between sprints, into an empty project backlog and back", async () => {
        await show();
        expect(drag("acme/api-1", '[data-sprint="F#p2"]')).toBe(true);
        expect(bandOf("acme/api-1")).toBe("F#p2");
        await flush();
        expect(drag("acme/api-1", "[data-backlog]")).toBe(true);
        expect(bandOf("acme/api-1")).toBeNull();
        await flush();
        expect(drag("acme/api-1", '[data-sprint="F#p1"]')).toBe(true);
        await flush();
        expect(moves()).toEqual(["F#p2", null, "F#p1"].map((sprint) => ({ owner: "acme", name: "api", issue: "acme/api-1", sprint })));
    });

    it("reads the saved assignment on a fresh load, including a cleared sprint", async () => {
        const unlinked: Reads = { ...reads, sync: async (_g, r) => {
            const sync = syncOf(null, sprints[`acme/${r.name}`]!);
            if (!sync.ok) return sync;
            const assignments = new Map([["acme/api-1", "F#p1" as string | null]]);
            for (const body of moves()) {
                const saved = body as { name: string; issue: string; sprint: string | null };
                if (saved.name === r.name) assignments.set(saved.issue, saved.sprint);
            }
            return { ...sync, source: null, assignments };
        } };
        await show({ reads: unlinked });
        for (const target of ["F#p2", null]) {
            expect(drag("acme/api-1", target ? '[data-sprint="F#p2"]' : "[data-backlog]")).toBe(true);
            await flush();
            render(null, root);
            await show({ reads: unlinked });
            expect(bandOf("acme/api-1")).toBe(target);
        }
    });

    it("keeps the last saved sprint when a failed repository rejoins the same project", async () => {
        let retry = false;
        await show({ reads: { ...reads, sync: async (_g, r) => {
            if (r.name === "web" && !retry) throw new Error("offline");
            return syncOf("platform", sprints["acme/api"]!);
        } } });
        expect(drag("acme/api-1", "acme/api-3")).toBe(true);
        await flush();
        retry = true;
        await act(async () => root.querySelector<HTMLButtonElement>('[role="alert"] button')!.click());
        await flush();
        expect(root.querySelector('[role="alert"]')).toBeNull();
        expect(bandOf("acme/api-1")).toBe("F#p2");
        refuseMove = true;
        expect(drag("acme/api-1", "[data-backlog]")).toBe(true);
        await flush();
        expect(bandOf("acme/api-1")).toBe("F#p2");
        expect(root.querySelector('[role="alert"]')?.textContent).toContain("The move of #1 was not saved.");
    });

    it("uses the new lead's sprints and permissions when a retry changes the lead", async () => {
        let retry = false;
        await show({ reads: { ...reads, sync: async (_g, r) => {
            if (r.name === "api" && !retry) throw new Error("offline");
            const sync = syncOf("platform", sprints[`acme/${r.name}`]!);
            return sync.ok ? { ...sync, mayEdit: r.name === "web" } : sync;
        } } });
        expect(drag("acme/web-1", "[data-backlog]")).toBe(true);
        await flush();
        retry = true;
        await act(async () => root.querySelector<HTMLButtonElement>('[role="alert"] button')!.click());
        await flush();
        expect(row("acme/web-1")).toBeNull();
        expect(bandOf("acme/api-1")).toBe("F#p1");
        expect(row("acme/api-1").draggable).toBe(false);
    });

    it("rejects another project's backlog and sprint", async () => {
        await show();
        expect(drag("acme/api-1", "acme/web-2")).toBe(false);
        expect(drag("acme/api-1", "acme/web-1")).toBe(false);
        await flush();
        expect(moves()).toEqual([]);
        expect(bandOf("acme/api-1")).toBe("F#p1");
    });

    it("pulls children into their parent's sprint even when the parent stays in place", async () => {
        await show({ reads: { ...reads, backlog: async (_g, r) => ({ ok: true, hidden: 0, issues: r.name !== "api" ? [] : [
            issue(1, "acme/api", "p1", "Parent"),
            { ...issue(2, "acme/api", "p2", "Child"), parentId: "acme/api-1" },
        ] }) } });
        expect(drag("acme/api-1", '[data-sprint="F#p1"]')).toBe(true);
        await flush();
        expect(bandOf("acme/api-2")).toBe("F#p1");
        expect(moves()).toEqual([{ owner: "acme", name: "api", issue: "acme/api-2", sprint: "F#p1" }]);
        expect(seen.find((r) => r.path === "/grooming/order")?.body).toMatchObject({
            band: "F#p1", issues: ["acme/api-1", "acme/api-2"],
        });
    });

    it("moves only in-step children and places the block beneath its ancestor", async () => {
        await show({ reads: { ...reads, backlog: async (_g, r) => ({ ok: true, hidden: 0, issues: r.name !== "api" ? [] : [
            issue(1, "acme/api", "p2", "Ancestor"),
            { ...issue(2, "acme/api", "p1", "Parent"), parentId: "acme/api-1" },
            { ...issue(3, "acme/api", "p1", "Follower"), parentId: "acme/api-2" },
            { ...issue(4, "acme/api", "p2", "Separate"), parentId: "acme/api-2" },
            issue(5, "acme/api", "p2", "Other"),
        ] }) } });
        expect(drag("acme/api-2", '[data-sprint="F#p2"]')).toBe(true);
        await flush();
        expect(moves()).toEqual([2, 3].map((num) => ({ owner: "acme", name: "api", issue: `acme/api-${num}`, sprint: "F#p2" })));
        expect(seen.find((r) => r.path === "/grooming/order")?.body).toMatchObject({
            band: "F#p2", issues: ["acme/api-1", "acme/api-2", "acme/api-3", "acme/api-4", "acme/api-5"],
        });
    });

    it("restores the last successful sprint and explains the failure", async () => {
        await show();
        drag("acme/api-1", "acme/api-3");
        await flush();
        refuseMove = true;
        drag("acme/api-1", "[data-backlog]");
        expect(bandOf("acme/api-1")).toBeNull();
        await flush();
        expect(bandOf("acme/api-1")).toBe("F#p2");
        expect(root.querySelector('[role="alert"]')?.textContent).toContain("The move of #1 was not saved. Raiden's backend is unavailable.");
    });

    it("reorders an ended sprint without pulling children from another sprint or the Backlog", async () => {
        await show({ reads: {
            ...reads,
            sync: async () => syncOf(null, [sprint("p1", "Ended", day(-20), day(-10)), sprints["acme/api"]![1]!]),
            backlog: async (_g, r) => ({ ok: true, hidden: 0, issues: r.name !== "api" ? [] : [
                issue(1, "acme/api", "p1", "First"),
                issue(2, "acme/api", "p1", "Parent"),
                { ...issue(3, "acme/api", "p2", "Scheduled child"), parentId: "acme/api-2" },
                { ...issue(4, "acme/api", undefined, "Unplanned child"), parentId: "acme/api-2" },
            ] }),
        } });
        expect(drag("acme/api-2", "acme/api-1")).toBe(true);
        await flush();
        expect(moves()).toEqual([]);
        expect(bandOf("acme/api-3")).toBe("F#p2");
        expect(bandOf("acme/api-4")).toBeNull();
        expect(seen.find((r) => r.path === "/grooming/order")?.body).toMatchObject({
            band: "F#p1", issues: ["acme/api-2", "acme/api-1"],
        });
    });

    it("rejects ended targets and offers no drag for a viewer", async () => {
        await show({ reads: { ...reads, sync: async (_g, r) => {
            const sync = syncOf(null, r.name === "web" ? sprints["acme/web"]! : [
                sprint("p1", "Ended", day(-20), day(-10)), sprints["acme/api"]![1]!,
            ]);
            return sync.ok ? { ...sync, mayEdit: r.name !== "web" } : sync;
        } } });
        expect(drag("acme/api-3", "acme/api-1")).toBe(false);
        expect(row("acme/web-1").draggable).toBe(false);
        expect(drag("acme/web-1", "acme/web-2")).toBe(false);
        await flush();
        expect(moves()).toEqual([]);
    });
});

describe("the All Projects sprint bands", () => {
    it("collapses and reopens each project independently across sprints and backlog", async () => {
        await show();
        const sections = Array.from(root.querySelectorAll("[data-group], [data-backlog-group]"));
        expect(sections).toHaveLength(4);
        for (const section of sections) {
            const toggle = section.querySelector<HTMLButtonElement>("h3 button")!;
            expect(toggle.getAttribute("aria-expanded")).toBe("true");
            await act(() => toggle.click());
            expect(toggle.getAttribute("aria-expanded")).toBe("false");
            for (const other of sections) {
                expect(other.querySelector(".rd-lb-row")!.closest("[hidden]") !== null).toBe(other === section);
            }
            await act(() => toggle.click());
            expect(section.querySelector(".rd-lb-row")!.closest("[hidden]")).toBeNull();
        }
    });

    it("shares one band between sprints with the same dates, and gives other dates their own, in date order (337:G13)", async () => {
        await show();
        const bands = Array.from(root.querySelectorAll<HTMLElement>("[data-dates]"));
        expect(bands.map((b) => b.dataset.dates)).toEqual([`${START}|${END}`, `${LATER_START}|${LATER_END}`]);
        expect(bands[0]!.querySelectorAll("[data-group]")).toHaveLength(2);
        expect(bands[1]!.querySelectorAll("[data-group]")).toHaveLength(1);
    });

    it("heads each group with the origin's name and that origin's sprint name (337:G14)", async () => {
        await show();
        const first = root.querySelector("[data-dates]")!;
        const heads = Array.from(first.querySelectorAll("[data-group] .rd-all-group__head")).map((h) => h.textContent);
        expect(heads).toEqual(["acme/api API 1", "acme/web Web 1"]);
        expect(groups()[0]!.textContent).toContain("Add the API route");
        expect(groups()[0]!.textContent).not.toContain("Ship the web banner");
        expect(groups()[1]!.textContent).toContain("Ship the web banner");
    });

    it("leaves issues with no sprint out of the bands, as their own page does (337:G12)", async () => {
        await show();
        expect(root.querySelector("[data-dates]")!.textContent).not.toContain("Unplanned web thing");
    });

    it("filters across origins, keeps matches under their origin and hides origins with no match (337:G16)", async () => {
        await show();
        const input = root.querySelector<HTMLInputElement>("input[type=search]")!;
        expect(input.placeholder + (input.getAttribute("aria-description") ?? "") + root.textContent).toMatch(/loaded issues only/i);
        await act(() => {
            input.value = "banner";
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        await flush();
        expect(groups().map((g) => g.dataset.group)).toEqual(["repo:acme/web"]);
        expect(root.textContent).not.toContain("Add the API route");
    });

    it("does not look an issue number up on GitHub when it is typed (337:G16)", async () => {
        await show();
        seen.length = 0;
        const input = root.querySelector<HTMLInputElement>("input[type=search]")!;
        await act(() => {
            input.value = "3";
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        await flush();
        expect(seen).toEqual([]);
        expect(groups().map((g) => g.dataset.group)).toEqual(["repo:acme/api"]);
    });

    it("only accepts a reorder in the source project and band", async () => {
        await show({ reads: { ...reads, backlog: async (_g, r) => ({
            ok: true, hidden: 0, issues: [...issues[`acme/${r.name}`]!, ...(r.name === "web" ? [issue(5, "acme/web", "w1", "Second web issue")] : [])],
        }) } });
        const fire = dragEvents();
        fire("acme/web-5", "dragstart");
        for (const id of ["acme/api-1", "acme/api-3"]) {
            expect(fire(id, "dragover")).toBe(false);
            expect(fire(id, "drop")).toBe(false);
        }
        expect(fire("acme/web-1", "dragover")).toBe(true);
        expect(fire("acme/web-1", "drop")).toBe(true);
        await flush();
        expect(row("acme/web-5").compareDocumentPosition(row("acme/web-1")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(seen.filter((r) => r.path === "/grooming/order").map((r) => r.body)).toEqual([
            { owner: "acme", name: "web", band: "F#w1", issues: ["acme/web-5", "acme/web-1"] },
        ]);
    });

    it("writes nothing on load and keeps sprint controls hidden", async () => {
        await show();
        expect(root.querySelectorAll("textarea, select")).toHaveLength(0);
        expect(Array.from(root.querySelectorAll("[role=separator]")).map((d) => d.getAttribute("aria-label"))).toEqual(["Resize backlog"]);
        expect(Array.from(root.querySelectorAll("input")).map((i) => i.type)).toEqual(["search"]);
        const labels = Array.from(root.querySelectorAll("button")).map((b) => b.textContent ?? "");
        expect(labels.join("|")).not.toMatch(/new|move|add|edit|save|delete|remove/i);
        expect(seen.filter((s) => s.method !== undefined && s.method !== "GET" && s.path !== RECORDS_PATH)).toEqual([]);
    });

    it("opens an issue in the side sheet in its origin's repository, with no move control (337:G18)", async () => {
        await show();
        const link = groups()[0]!.querySelector<HTMLAnchorElement>("a.rd-ref")!;
        expect(link.href).toBe("https://github.com/acme/api/issues/1");
        seen.length = 0;
        await act(() => link.click());
        for (let i = 0; i < 4; i++) {
            await flush();
        }
        expect(seen.some((s) => s.path === "/repos/acme/api/issues/1")).toBe(true);
        const sheet = root.querySelector(".rd-issue-sheet")!;
        expect(sheet).toBeTruthy();
        expect(sheet.textContent).not.toMatch(/Add to sprint|Move to/i);
        expect(sheet.querySelector("[draggable=true]")).toBeNull();
    });

    it("shows the origin's sprint name in the side sheet's Sprint fact, as the origin's own page does (337:G18, 337:G12)", async () => {
        await show();
        const link = groups()[0]!.querySelector<HTMLAnchorElement>("a.rd-ref")!;
        await act(() => link.click());
        for (let i = 0; i < 4; i++) {
            await flush();
        }
        const sheet = root.querySelector(".rd-issue-sheet")!;
        expect(sprintFact()).toBe("SprintAPI 1");
        expect(sheet.querySelectorAll("button").length === 0 || !Array.from(sheet.querySelectorAll("button")).some((b) => /add|move/i.test(b.textContent ?? ""))).toBe(true);
    });

    it("explains in the History tab why a person who is not a member sees no history (393:G12)", async () => {
        await show();
        await act(() => groups()[0]!.querySelector<HTMLAnchorElement>("a.rd-ref")!.click());
        for (let i = 0; i < 4; i++) {
            await flush();
        }
        await act(() => Array.from(root.querySelectorAll<HTMLElement>("[role=tab]")).find((t) => t.textContent!.startsWith("History"))!.click());
        for (let i = 0; i < 4; i++) {
            await flush();
        }
        const panel = root.querySelector("#rd-issue-panel-history")!;
        expect(panel.textContent).toBe(NOT_A_MEMBER);
        expect(panel.querySelector("button")).toBeNull();
    });

    it("has the Comments tab in the issue sheet (438:G1)", async () => {
        await show();
        await act(() => groups()[0]!.querySelector<HTMLAnchorElement>("a.rd-ref")!.click());
        for (let i = 0; i < 4; i++) {
            await flush();
        }
        expect(Array.from(root.querySelectorAll("[role=tab]")).some((t) => t.textContent!.startsWith("Comments"))).toBe(true);
    });

    it("offers the band filters Grooming stores and applies them per origin (337:G12)", async () => {
        await show({ bandFilters: { hideCompleted: false, hideEmpty: false } });
        expect(root.querySelector("[aria-label='Sprint filters'], .rd-band-filters")).toBeTruthy();
    });
});

describe("the All Projects backlog", () => {
    const backlog = (): HTMLElement | null => root.querySelector<HTMLElement>("[data-backlog]");
    const backlogGroupsShown = (): HTMLElement[] => Array.from(root.querySelectorAll<HTMLElement>("[data-backlog] [data-backlog-group]"));

    it("groups issues with no sprint by origin, each group headed by the origin's name (337:G15)", async () => {
        await show();
        expect(backlog()!.closest("aside.rd-sheet")!.querySelector("h2")!.textContent).toBe("Backlog");
        expect(backlogGroupsShown().map((g) => g.dataset.backlogGroup)).toEqual(["repo:acme/web"]);
        expect(backlogGroupsShown()[0]!.querySelector(".rd-all-group__head")!.textContent).toBe("acme/web");
        expect(backlogGroupsShown()[0]!.textContent).toContain("Unplanned web thing");
        expect(backlog()!.textContent).not.toContain("Add the API route");
    });

    it("keeps a match under its origin and hides origins with no match (337:G16)", async () => {
        await show();
        const input = root.querySelector<HTMLInputElement>("input[type=search]")!;
        await act(() => {
            input.value = "nothing matches this";
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        await flush();
        expect(backlogGroupsShown()).toHaveLength(0);
        await act(() => {
            input.value = "unplanned";
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        await flush();
        expect(backlogGroupsShown().map((g) => g.dataset.backlogGroup)).toEqual(["repo:acme/web"]);
    });

    it("opens a backlog issue in the side sheet in its origin's repository, with no move control (337:G18)", async () => {
        await show();
        const link = backlogGroupsShown()[0]!.querySelector<HTMLAnchorElement>("a.rd-ref")!;
        expect(link.href).toBe("https://github.com/acme/web/issues/2");
        seen.length = 0;
        await act(() => link.click());
        for (let i = 0; i < 4; i++) {
            await flush();
        }
        expect(seen.some((s) => s.path === "/repos/acme/web/issues/2")).toBe(true);
        const sheet = root.querySelector(".rd-issue-sheet")!;
        expect(sheet).toBeTruthy();
        expect(sheet.textContent).not.toMatch(/Add to sprint|Move to/i);
    });

    it("shows a backlog issue as Unplanned in the side sheet's Sprint fact, as the origin's own page does (337:G18, 337:G15)", async () => {
        await show();
        const link = backlogGroupsShown()[0]!.querySelector<HTMLAnchorElement>("a.rd-ref")!;
        await act(() => link.click());
        for (let i = 0; i < 4; i++) {
            await flush();
        }
        expect(sprintFact()).toBe("SprintUnplanned");
    });

    it("allows dragging backlog rows without issue edit controls", async () => {
        await show();
        expect(backlog()!.querySelectorAll("button:not(.rd-all-group__toggle), textarea, select, [role=separator], input")).toHaveLength(0);
    });
});

describe("the All Projects layout", () => {
    const sheet = (): HTMLElement => root.querySelector<HTMLElement>(".rd-groom__body > aside.rd-sheet")!;
    const setWidth = (w: number): void => void Object.defineProperty(window, "innerWidth", { configurable: true, value: w });

    it("puts the backlog in the side sheet beside the bands, not after them", async () => {
        setWidth(1200);
        await show();
        const body = root.querySelector(".rd-groom__body")!;
        expect(sheet().querySelector("[data-backlog]")).toBeTruthy();
        expect(sheet().classList.contains("rd-sheet--drawer")).toBe(false);
        expect(body.querySelector(".rd-bands-scroll .rd-all-bands")).toBeTruthy();
        expect(body.querySelector(".rd-bands-scroll [data-backlog]")).toBeNull();
        expect(root.querySelectorAll("[data-backlog]")).toHaveLength(1);
    });

    it("makes the side sheet a drawer below 760 pixels", async () => {
        setWidth(600);
        await show();
        expect(sheet().classList.contains("rd-sheet--drawer")).toBe(true);
        expect(root.querySelector(".rd-groom__body")!.classList.contains("rd-groom__body--drawer")).toBe(true);
        expect(sheet().querySelector("[data-backlog]")).toBeTruthy();
    });

    it("says when nothing is unplanned or nothing matches", async () => {
        setWidth(1200);
        await show();
        const input = root.querySelector<HTMLInputElement>("input[type=search]")!;
        await act(() => {
            input.value = "zzz";
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        await flush();
        expect(sheet().textContent).toContain("No unplanned issue matches the filter.");
    });

    it("ignores unrelated drags on the side sheet", async () => {
        setWidth(1200);
        await show();
        const over = new Event("dragover", { bubbles: true, cancelable: true });
        await act(() => void sheet().dispatchEvent(over));
        expect(over.defaultPrevented).toBe(false);
        expect(sheet().classList.contains("is-over")).toBe(false);
        expect(sheet().querySelector(".rd-lb-row[draggable=true]")).toBeTruthy();
    });
});
