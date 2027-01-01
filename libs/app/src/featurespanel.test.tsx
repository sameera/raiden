// @vitest-environment jsdom
// Story #450 (epic #444): selecting an item or a link shows the epics behind it.
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { FeaturesPage } from "./features.tsx";
import type { GitHubGateway } from "./gateway.ts";
import { createRepoStore, RepoContext, type Repo } from "./repo.tsx";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const COMMIT: string = "0f3c9a1d5e7b2c4a6f8e0d1c2b3a4958674f0e1d";

const GRAPH = {
    commit: COMMIT,
    builtAt: "2027-01-01T10:00:00Z",
    nodes: [
        { id: "f1", type: "feature", number: 1, title: "Timeline feature", aliases: [], summary: "Shows the plan." },
        { id: "f2", type: "feature", number: 2, title: "Updates feature", aliases: [], summary: "" },
        { id: "client", type: "concept", title: "GitHub client", aliases: [], summary: "", touches: [] },
        {
            id: "sidebar", type: "concept", title: "Sidebar", aliases: ["nav", "rail"], summary: "The list of pages.", touches: ["client"],
            log: [
                { date: "2027-01-01", issues: [10], title: "first decision", text: "It began." },
                { date: "2027-03-01", issues: [11, 12], title: "second decision", text: "It changed." },
            ],
        },
    ],
    edges: [{ s: "f1", t: "sidebar", epics: [10, 11] }, { s: "f1", t: "client", epics: [10] }, { s: "f2", t: "sidebar", epics: [12] }, { s: "client", t: "sidebar" }],
    epics: { 10: { title: "Old epic", open: false, feature: 1 }, 11: { title: "Open epic", open: true, feature: 1 }, 12: { title: "Update epic", open: false, feature: 2 } },
};

type Graph = Record<string, unknown> & { nodes: unknown[]; edges: unknown[] };

const ok = (body: unknown): GitHubResult => ({ ok: true, status: 200, body });

let root: HTMLElement;

const advance = (): Promise<void> => act(async () => void (await vi.advanceTimersByTimeAsync(1)));
// Lets answers arrive and the picture be placed.
const settle = async (): Promise<void> => {
    for (let i = 0; i < 8; i++) {
        await advance();
    }
};

const q = <T extends Element = Element>(selector: string): T => root.querySelector(selector) as T;
const panel = (): HTMLElement => q<HTMLElement>(".rd-features__panel");
const heading = (): string => panel().querySelector("h2")?.textContent ?? "";
// The section under a heading of the panel.
const section = (title: string): Element | undefined => [...panel().querySelectorAll("section")].find((s) => s.querySelector("h3")!.textContent!.startsWith(title));
const rows = (title: string): string[] => [...(section(title)?.querySelectorAll("li") ?? [])].map((li) => li.textContent!);
const bright = (): string[] => [...root.querySelectorAll(".rd-graph__node.is-on")].map((e) => e.getAttribute("data-node")!).sort();
const dimmed = (): boolean => q("svg.rd-graph").classList.contains("is-dimmed");

const pointer = (target: Element, type: string, x: number = 10, y: number = 10): Promise<void> =>
    act(() => void target.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 })));
// A press and release at one place, on the picture.
async function press(selector: string): Promise<void> {
    await pointer(q(selector), "pointerdown");
    await pointer(q("svg.rd-graph"), "pointerup");
}
const select = (id: string): Promise<void> => press(`[data-node="${id}"]`);
const selectLink = (key: string): Promise<void> => press(`[data-edge="${key}"]`);
const choose = async (text: string): Promise<void> => {
    await act(() => void [...panel().querySelectorAll("button")].find((b) => b.textContent!.startsWith(text))!.click());
};

async function open(graph: Graph = GRAPH, answer?: () => Promise<GitHubResult>): Promise<void> {
    const gateway: GitHubGateway = {
        async request(request: GitHubRequest): Promise<GitHubResult> {
            const build: boolean = (request.body as { build?: boolean }).build === true;
            return answer ? (build ? answer() : ok({ state: "build-due", graph })) : ok({ state: "current", graph });
        },
    };
    await act(() => {
        render(
            <RepoContext.Provider value={createRepoStore(WIDGETS)}>
                <FeaturesPage live={{ gateway, login: "ada" }} />
            </RepoContext.Provider>,
            root,
        );
    });
    await settle();
}

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    root = document.createElement("div");
    document.body.appendChild(root);
});
afterEach(() => {
    act(() => render(null, root));
    root.remove();
    vi.useRealTimers();
});

describe("with nothing selected (444:G32)", () => {
    it("lists every feature and concept, most linked first, with that number (444:G32)", async () => {
        await open();
        expect(rows("Features")).toEqual(["Timeline feature2 links", "Updates feature1 link"]);
        expect(rows("Concepts")).toEqual(["Sidebar3 links", "GitHub client2 links"]);
        expect(dimmed()).toBe(false);
    });

    it("selects in the graph the item the person chooses (444:G32, 444:G33)", async () => {
        await open();
        await choose("Updates feature");
        expect(heading()).toBe("Updates feature");
        expect(bright()).toEqual(["f2", "sidebar"]);
        expect(q("[data-node=\"f2\"]").classList.contains("is-selected")).toBe(true);
    });
});

describe("a selected item (444:G33)", () => {
    it("stays bright with what is linked to it, and the rest dims (444:G33)", async () => {
        await open();
        await select("f1");
        expect(dimmed()).toBe(true);
        expect(bright()).toEqual(["client", "f1", "sidebar"]);
        expect([...root.querySelectorAll(".rd-graph__edge.is-on")].map((e) => e.getAttribute("data-link"))).toEqual(["f1 sidebar", "f1 client"]);
        // The selection holds after the pointer leaves.
        await pointer(q("[data-node=\"f2\"]"), "pointermove");
        expect(bright()).toEqual(["f2", "sidebar"]);
        await act(() => void q("svg.rd-graph").dispatchEvent(new MouseEvent("pointerleave")));
        expect(bright()).toEqual(["client", "f1", "sidebar"]);
    });

    it("shows its summary, linked items with their epics, and epics with open ones first (444:G33)", async () => {
        await open();
        await select("f1");
        expect(heading()).toBe("Timeline feature");
        expect(panel().textContent).toContain("Shows the plan.");
        expect(rows("Concepts")).toEqual(["Sidebar2 epics", "GitHub client1 epic"]);
        expect(rows("Epics")).toEqual(["#11 Open epic Open", "#10 Old epic Closed"]);
        expect(section("Decision history")).toBeUndefined();
        expect(panel().textContent).not.toContain("Also called");
    });

    it("is not selected by a drag (444:G33)", async () => {
        await open();
        await pointer(q("[data-node=\"f1\"]"), "pointerdown");
        await pointer(q("svg.rd-graph"), "pointermove", 200, 150);
        await pointer(q("svg.rd-graph"), "pointerup", 200, 150);
        expect(heading()).toBe("");
    });
});

describe("a selected concept (444:G34)", () => {
    it("also shows its other names, linked concepts and decision history, newest first (444:G34)", async () => {
        await open();
        await select("sidebar");
        expect(panel().textContent).toContain("Also called: nav, rail");
        expect(panel().textContent).toContain("The list of pages.");
        expect(rows("Features")).toEqual(["Timeline feature2 epics", "Updates feature1 epic"]);
        expect(rows("Linked concepts")).toEqual(["GitHub client2 links"]);
        expect(rows("Epics")).toEqual(["#11 Open epic Open", "#12 Update epic Closed", "#10 Old epic Closed"]);
        const history: Element = section("Decision history")!;
        expect([...history.querySelectorAll("summary")].map((s) => s.textContent)).toEqual(["2027-03-01 · second decision", "2027-01-01 · first decision"]);
        expect(history.querySelector("details")!.textContent).toContain("It changed.");
    });
});

describe("a selected link (444:G35)", () => {
    it("names both ends and lists its epics (444:G35)", async () => {
        await open();
        await selectLink("f1 sidebar");
        expect(rows("Link between")).toEqual(["Timeline featurefeature", "Sidebarconcept"]);
        expect(rows("2 epics")).toEqual(["#11 Open epic Open", "#10 Old epic Closed"]);
        expect(bright()).toEqual(["f1", "sidebar"]);
        expect([...root.querySelectorAll(".rd-graph__edge.is-on")].map((e) => e.getAttribute("data-link"))).toEqual(["f1 sidebar"]);
    });

    it("says which concept page lists the other, or that both do (444:G35)", async () => {
        await open();
        await selectLink("client sidebar");
        expect(rows("Link between")).toEqual(["GitHub clientconcept", "Sidebarconcept"]);
        expect(panel().textContent).toContain("The page of Sidebar lists GitHub client.");
        act(() => render(null, root));
        const both: Graph = { ...GRAPH, nodes: GRAPH.nodes.map((n) => (n.id === "client" ? { ...n, touches: ["sidebar"] } : n)) };
        await open(both);
        await selectLink("client sidebar");
        expect(panel().textContent).toContain("The pages of GitHub client and Sidebar list each other.");
    });
});

describe("links to GitHub (444:G36)", () => {
    const hrefs = (): string[] => [...panel().querySelectorAll("a")].map((a) => a.getAttribute("href")!);
    const ISSUES: string = "https://github.com/acme/widgets/issues";
    const PAGES: string = `https://github.com/acme/widgets/blob/${COMMIT}/.nexus/concepts`;

    it("open the feature's and the epics' issues (444:G36)", async () => {
        await open();
        await select("f1");
        expect(hrefs()).toEqual([`${ISSUES}/1`, `${ISSUES}/11`, `${ISSUES}/10`]);
        expect([...panel().querySelectorAll("a")].every((a) => a.getAttribute("target") === "_blank")).toBe(true);
    });

    it("open a concept's page at the graph's commit, and the issues of its history (444:G36)", async () => {
        await open();
        await select("sidebar");
        expect(hrefs()).toEqual([`${PAGES}/sidebar.md`, ...[11, 12, 10, 11, 12, 10].map((n) => `${ISSUES}/${n}`)]);
        await selectLink("client sidebar");
        expect(hrefs()).toEqual([`${PAGES}/sidebar.md`, `${PAGES}/client.md`]);
    });
});

describe("text from the repository (444:G39)", () => {
    it("shows titles, summaries and decision history as plain text (444:G39)", async () => {
        const markup: string = "<img src=x onerror=alert(1)> **bold** <b>b</b>";
        const graph: Graph = {
            ...GRAPH,
            nodes: GRAPH.nodes.map((n) => (n.id === "sidebar" ? { ...n, title: markup, summary: markup, aliases: [markup], log: [{ date: "2027-01-01", issues: [], title: markup, text: markup }] } : n)),
            epics: { ...GRAPH.epics, 10: { title: markup, open: false, feature: 1 } },
        };
        await open(graph);
        await select("sidebar");
        expect(panel().querySelector("img, b")).toBeNull();
        expect(heading()).toBe(markup);
        expect(panel().querySelector("summary")!.textContent).toBe(`2027-01-01 · ${markup}`);
        expect(panel().querySelector("details p")!.textContent!.trim()).toBe(markup);
        expect(rows("Epics")).toContain(`#10 ${markup} Closed`);
    });
});

describe("clearing the selection (444:G50)", () => {
    it("happens on Show all items (444:G50)", async () => {
        await open();
        await select("f1");
        await choose("Show all items");
        expect(heading()).toBe("");
        expect(rows("Features")).toHaveLength(2);
        expect(dimmed()).toBe(false);
    });

    it("happens on a click on the background, and not on a drag of it (444:G50)", async () => {
        await open();
        await selectLink("f1 sidebar");
        await pointer(q("svg.rd-graph"), "pointerdown");
        await pointer(q("svg.rd-graph"), "pointermove", 90, 70);
        await pointer(q("svg.rd-graph"), "pointerup", 90, 70);
        expect(section("Link between")).toBeDefined();
        await press("svg.rd-graph");
        expect(section("Link between")).toBeUndefined();
        expect(dimmed()).toBe(false);
    });
});

describe("a newer graph on an open page (444:G31)", () => {
    it("keeps the selection, and drops one whose item is gone (444:G31)", async () => {
        for (const gone of [false, true]) {
            let finish: (result: GitHubResult) => void = () => undefined;
            await open(GRAPH, () => new Promise<GitHubResult>((done) => (finish = done)));
            await select("f2");
            const newer: Graph = { ...GRAPH, commit: "bbbbbbb222", nodes: gone ? GRAPH.nodes.filter((n) => n.id !== "f2") : GRAPH.nodes, edges: gone ? GRAPH.edges.filter((e) => e.s !== "f2") : GRAPH.edges };
            await act(async () => finish(ok({ state: "current", graph: newer })));
            await settle();
            expect(heading()).toBe(gone ? "" : "Updates feature");
            expect(dimmed()).toBe(!gone);
            act(() => render(null, root));
        }
    });
});
