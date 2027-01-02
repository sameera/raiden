// @vitest-environment jsdom
// Story #451 (epic #444): search and filters narrow the graph.
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { FeaturesPage } from "./features.tsx";
import type { GitHubGateway } from "./gateway.ts";
import { createRepoStore, RepoContext, type Repo } from "./repo.tsx";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };

const concept = (id: string, title: string, aliases: string[] = []) => ({ id, type: "concept", title, aliases, summary: "", touches: [] });

// f1 - sidebar (2 epics) - client (concept link) - cache (concept link); f2 - cache (1 epic).
const GRAPH = {
    commit: "0f3c9a1d5e7b2c4a6f8e0d1c2b3a4958674f0e1d",
    builtAt: "2027-01-01T10:00:00Z",
    nodes: [
        { id: "f1", type: "feature", number: 1, title: "Timeline feature", aliases: [], summary: "" },
        { id: "f2", type: "feature", number: 2, title: "Updates feature", aliases: [], summary: "" },
        concept("sidebar", "Sidebar", ["Navigation rail"]),
        concept("client", "GitHub client"),
        concept("cache", "Cache"),
    ],
    edges: [{ s: "f1", t: "sidebar", epics: [10, 11] }, { s: "client", t: "sidebar" }, { s: "cache", t: "client" }, { s: "f2", t: "cache", epics: [12] }],
    epics: { 10: { title: "Old epic", open: false, feature: 1 }, 11: { title: "Open epic", open: true, feature: 1 }, 12: { title: "Update epic", open: false, feature: 2 } },
};

type Graph = typeof GRAPH;

const ALL: string[] = ["cache", "client", "f1", "f2", "sidebar"];
const ALL_LINKS: string[] = ["cache client", "client sidebar", "f1 sidebar", "f2 cache"];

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
const search = (): HTMLInputElement => q<HTMLInputElement>("input[type=\"search\"]");
const listed = (): string[] => [...panel().querySelectorAll("li")].map((li) => li.textContent!);
const drawn = (): string[] => [...root.querySelectorAll(".rd-graph__node")].map((e) => e.getAttribute("data-node")!).sort();
const links = (): string[] => [...root.querySelectorAll(".rd-graph__edge")].map((e) => e.getAttribute("data-link")!).sort();
const control = <T extends HTMLElement>(label: string): T => [...root.querySelectorAll("label")].find((l) => l.textContent!.startsWith(label))!.querySelector("select, input") as T;
const steps = (): HTMLSelectElement => control<HTMLSelectElement>("Show");
const conceptLinks = (): HTMLInputElement => control<HTMLInputElement>("Concept links");
const minimum = (): HTMLSelectElement => control<HTMLSelectElement>("Min. epics per feature link");

async function type(text: string): Promise<void> {
    await act(() => {
        search().value = text;
        search().dispatchEvent(new Event("input", { bubbles: true }));
    });
}
async function pick(select: HTMLSelectElement, value: string): Promise<void> {
    await act(() => {
        select.value = value;
        select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await settle();
}
async function toggleConceptLinks(): Promise<void> {
    await act(() => void conceptLinks().click());
    await settle();
}
const pointer = (target: Element, kind: string): Promise<void> => act(() => void target.dispatchEvent(new MouseEvent(kind, { bubbles: true, clientX: 10, clientY: 10, button: 0 })));
// A press and release at one place, on the picture.
async function press(selector: string): Promise<void> {
    await pointer(q(selector), "pointerdown");
    await pointer(q("svg.rd-graph"), "pointerup");
    await settle();
}
const select = (id: string): Promise<void> => press(`[data-node="${id}"]`);
async function choose(text: string): Promise<void> {
    await act(() => void [...panel().querySelectorAll("button")].find((b) => b.textContent!.startsWith(text))!.click());
    await settle();
}

// `early` runs when the picture shows but is not placed yet.
async function open(graph: Graph = GRAPH, build?: () => Promise<GitHubResult>, early?: () => Promise<void>): Promise<void> {
    const gateway: GitHubGateway = {
        async request(request: GitHubRequest): Promise<GitHubResult> {
            if (!build) {
                return ok({ state: "current", graph });
            }
            return (request.body as { build?: boolean }).build === true ? build() : ok({ state: "build-due", graph });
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
    if (early) {
        await act(async () => void (await Promise.resolve()));
        await early();
    }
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

describe("the search field (444:G40)", () => {
    it("lists every feature and concept whose name or other name contains the text (444:G40)", async () => {
        await open();
        await type("FEATURE");
        expect(listed()).toEqual(["Timeline feature1 link", "Updates feature1 link"]);
        await type("rail");
        expect(listed()).toEqual(["Sidebar2 links"]);
        await type("");
        expect(listed()).toHaveLength(5);
    });

    it("also searches while an item is selected (444:G40)", async () => {
        await open();
        await select("f1");
        await type("cach");
        expect(heading()).toBe("");
        expect(listed()).toEqual(["Cache2 links"]);
        await type("");
        expect(heading()).toBe("Timeline feature");
    });
});

describe("the matches (444:G50)", () => {
    it("shows their number, or that nothing matches (444:G50)", async () => {
        await open();
        await type("feature");
        expect(panel().querySelector("h3")!.textContent).toBe("2 matches");
        await type("sidebar");
        expect(panel().querySelector("h3")!.textContent).toBe("1 match");
        await type("nowhere");
        expect(panel().textContent).toContain("Nothing matches.");
        expect(listed()).toEqual([]);
    });

    it("selects the match the person clicks, and empties the search (444:G50)", async () => {
        await open();
        await type("updates");
        await choose("Updates feature");
        expect(heading()).toBe("Updates feature");
        expect(search().value).toBe("");
    });

    it("gives way to all items on a click on the background (444:G50)", async () => {
        await open();
        await select("f1");
        await type("cache");
        await press("svg.rd-graph");
        expect(search().value).toBe("");
        expect(heading()).toBe("");
        expect(listed()).toHaveLength(5);
    });
});

describe("one or two steps around the selection (444:G41)", () => {
    it("show only the items within that many links (444:G41)", async () => {
        await open();
        await select("f1");
        await pick(steps(), "1");
        expect(drawn()).toEqual(["f1", "sidebar"]);
        await pick(steps(), "2");
        expect(drawn()).toEqual(["client", "f1", "sidebar"]);
        await pick(steps(), "0");
        expect(drawn()).toEqual(ALL);
    });

    it("count from both ends of a selected link (444:G41)", async () => {
        await open();
        await press("[data-edge=\"client sidebar\"]");
        await pick(steps(), "1");
        expect(drawn()).toEqual(["cache", "client", "f1", "sidebar"]);
    });

    it("follow the selection, and show all once it is cleared (444:G41, 444:G50)", async () => {
        await open();
        await pick(steps(), "1");
        expect(drawn()).toEqual(ALL);
        await select("f1");
        expect(drawn()).toEqual(["f1", "sidebar"]);
        await type("updates");
        await choose("Updates feature");
        expect(drawn()).toEqual(["cache", "f2"]);
        await choose("Show all items");
        expect(drawn()).toEqual(ALL);
    });

    it("count visible links only (444:G41, 444:G42)", async () => {
        await open();
        await select("f1");
        await pick(steps(), "2");
        await toggleConceptLinks();
        expect(drawn()).toEqual(["f1", "sidebar"]);
    });
});

describe("the link filters (444:G42)", () => {
    it("hide the concept links when turned off, and no item (444:G42)", async () => {
        await open();
        expect(links()).toEqual(ALL_LINKS);
        await toggleConceptLinks();
        expect(links()).toEqual(["f1 sidebar", "f2 cache"]);
        expect(drawn()).toEqual(ALL);
        await toggleConceptLinks();
        expect(links()).toEqual(ALL_LINKS);
    });

    it("hide the feature links with fewer epics than the minimum (444:G42)", async () => {
        await open();
        expect([...minimum().options].map((o) => o.value)).toEqual(["1", "2"]);
        await pick(minimum(), "2");
        expect(links()).toEqual(["cache client", "client sidebar", "f1 sidebar"]);
        expect(drawn()).toEqual(ALL);
    });

    it("leave the panel's lists and the item's size as they were (444:G42, 444:G32)", async () => {
        await open();
        const size = (): string | null => q("circle[data-node=\"client\"]").getAttribute("r");
        const before: string | null = size();
        const list: string[] = listed();
        await toggleConceptLinks();
        expect(size()).toBe(before);
        expect(listed()).toEqual(list);
    });
});

describe("the picture while filters change what shows (444:G26)", () => {
    const world = (): string => q(".rd-graph__world").getAttribute("transform")!;
    const scroll = (): Promise<void> =>
        act(() => void q("svg.rd-graph").dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -300, clientX: 20, clientY: 20 })));
    const place = (id: string): [number, number] => {
        const e: Element = q(`.rd-graph__node[data-node="${id}"]`);
        return [Number(e.getAttribute("cx") ?? e.getAttribute("x")), Number(e.getAttribute("cy") ?? e.getAttribute("y"))];
    };

    it("is fitted once placed, also when the person scrolls before that", async () => {
        await open();
        const fitted: string = world();
        await act(() => render(null, root));
        await open(GRAPH, undefined, scroll);
        expect(world()).toBe(fitted);

        await act(() => {
            conceptLinks().click();
        });
        await scroll();
        const scrolled: string = world();
        await settle();
        const after: string = world();
        expect(after).not.toBe(scrolled);
        await act(() => void [...root.querySelectorAll("button")].find((b) => b.textContent === "Fit to view")!.click());
        expect(world()).toBe(after);
    });

    it("stays fitted when a drag of the background is still held once it is placed", async () => {
        await open();
        const drag = (kind: string, x: number): Promise<void> =>
            act(() => void q("svg.rd-graph").dispatchEvent(new MouseEvent(kind, { bubbles: true, clientX: x, clientY: 10, button: 0 })));
        await act(() => {
            conceptLinks().click();
        });
        await drag("pointerdown", 10);
        await drag("pointermove", 60);
        await settle();
        const fitted: string = world();
        await drag("pointermove", 90);
        expect(world()).toBe(fitted);
    });

    it("keeps a moved view when the person selects the same item again", async () => {
        await open();
        await select("f1");
        await pick(steps(), "1");
        await scroll();
        const scrolled: string = world();
        await select("f1");
        await act(() => void window.dispatchEvent(new Event("resize")));
        expect(world()).toBe(scrolled);
    });

    it("brings hidden items back near their places", async () => {
        await open();
        const before: [number, number] = place("f2");
        await select("f1");
        await pick(steps(), "1");
        expect(drawn()).not.toContain("f2");
        await pick(steps(), "0");
        const [x, y] = place("f2");
        // The items settle again, so a hidden one moves a little. From a new start it lands 150 away.
        expect(Math.hypot(x - before[0], y - before[1])).toBeLessThan(100);
    });
});

describe("a newer graph on a narrowed page (444:G31)", () => {
    async function openBuilding(): Promise<(graph: Graph) => Promise<void>> {
        let finish: (result: GitHubResult) => void = () => undefined;
        await open(GRAPH, () => new Promise<GitHubResult>((done) => (finish = done)));
        return async (graph: Graph): Promise<void> => {
            await act(async () => finish(ok({ state: "current", graph })));
            await settle();
        };
    }

    it("keeps the search text and the filters (444:G31)", async () => {
        const arrive = await openBuilding();
        await select("f1");
        await pick(steps(), "2");
        await pick(minimum(), "2");
        await toggleConceptLinks();
        await type("side");
        await arrive({ ...GRAPH, commit: "bbbbbbb222" });
        expect(search().value).toBe("side");
        expect(steps().value).toBe("2");
        expect(minimum().value).toBe("2");
        expect(conceptLinks().checked).toBe(false);
        expect(drawn()).toEqual(["f1", "sidebar"]);
    });

    it("lowers the minimum number of epics when no link reaches it any more (444:G31, 444:G42)", async () => {
        const arrive = await openBuilding();
        await pick(minimum(), "2");
        await arrive({ ...GRAPH, commit: "bbbbbbb222", edges: GRAPH.edges.map((e) => (e.epics ? { ...e, epics: e.epics.slice(0, 1) } : e)) });
        expect(minimum().value).toBe("1");
        expect(links()).toEqual(ALL_LINKS);
    });
});
