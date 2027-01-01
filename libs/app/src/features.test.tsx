// @vitest-environment jsdom
// Story #447 (epic #444): the sidebar opens a Features page with the repository's graph.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { createRepoStore, type Repo, type RepoStore } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, type FakeGitHub } from "./testing/fakegraph.ts";
import type { GitHubGateway } from "./gateway.ts";
import { FEATURES_PATH } from "./featuresread.ts";
import { builtTime, commitUrl, shortCommit } from "./featurestamp.tsx";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const GADGETS: Repo = { owner: "acme", name: "gadgets", url: "https://github.com/acme/gadgets" };

const node = (id: string, type: "feature" | "concept", title: string) => ({ id, type, title, aliases: [], summary: "" });
const GRAPH = {
    commit: "abc1234567",
    builtAt: "2027-01-01T10:00:00Z",
    nodes: [node("f1", "feature", "Timeline feature"), node("sidebar", "concept", "Sidebar"), node("client", "concept", "GitHub client")],
    edges: [{ s: "f1", t: "sidebar", epics: [10, 11, 12] }, { s: "f1", t: "client", epics: [10] }, { s: "client", t: "sidebar" }],
    epics: {},
};
const EMPTY = { commit: "abc1234567", builtAt: "2027-01-01T10:00:00Z", nodes: [], edges: [], epics: {} };

const ok = (body: unknown): GitHubResult => ({ ok: true, status: 200, body });
type Answer = (body: { owner: string; name: string; build?: boolean }) => GitHubResult | Promise<GitHubResult>;

let root: HTMLElement;
let unmount: (() => void) | undefined;
let asked: GitHubRequest[];
const prefs: PreferenceStore = { get: async () => undefined, set: async () => undefined };
const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
const settle = async (): Promise<void> => {
    for (let i = 0; i < 8; i++) {
        await flush();
    }
};
const text = (): string => root.textContent ?? "";
const click = async (label: string): Promise<void> => {
    await act(() => void [...root.querySelectorAll("button")].find((b) => b.textContent === label || b.getAttribute("aria-label") === label)!.click());
    await settle();
};
const q = <T extends Element = Element>(selector: string): T => root.querySelector(selector) as T;
const all = (selector: string): Element[] => [...root.querySelectorAll(selector)];
const pageMessage = (): string => q(".rd-features__status")?.textContent ?? "";

beforeEach(() => {
    asked = [];
    root = document.createElement("div");
    document.body.appendChild(root);
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
});

function gatewayFor(answer: Answer): GitHubGateway {
    const github: FakeGitHub = fakeGitHub({ issues: [] });
    return {
        async request(request: GitHubRequest): Promise<GitHubResult> {
            if (request.path !== FEATURES_PATH) {
                return github.request(request);
            }
            asked.push(request);
            return answer(request.body as Parameters<Answer>[0]);
        },
    };
}

async function open(answer: Answer, repo: RepoStore = createRepoStore(WIDGETS), banner?: { icon: string }): Promise<void> {
    await act(async () => {
        unmount = await mountApp(root, {
            prefs,
            banner,
            signIn: createSignInController({ status: async () => "ada", signIn: async () => ({ login: "ada" }) }),
            gateway: gatewayFor(answer),
            repo,
        });
    });
    await settle();
}

async function openFeatures(answer: Answer, repo?: RepoStore): Promise<void> {
    await open(answer, repo);
    await click("Features");
}

const current: Answer = () => ok({ state: "current", graph: GRAPH });

describe("Features in the sidebar (444:G23)", () => {
    it("sits below Timeline in Planning, as an item like the others (444:G23)", async () => {
        await open(current);
        const items: Element[] = all(".rd-nav > *, .rd-nav > .rd-tooltip-host > *").filter((e) => e.matches(".rd-nav__group, .rd-nav__sep, .rd-nav-item") || e.querySelector(".rd-nav-item") !== null);
        const names: string[] = items.map((e) => e.getAttribute("aria-label") ?? e.querySelector(".rd-nav-item")?.getAttribute("aria-label") ?? e.textContent ?? "");
        expect(names.slice(names.indexOf("Planning"), names.indexOf("Planning") + 4)).toEqual(["Planning", "Grooming", "Timeline", "Features"]);
        const item: HTMLButtonElement = q<HTMLButtonElement>(".rd-nav-item[aria-label=\"Features\"]");
        expect(item.querySelector("svg")).not.toBeNull();
        expect(item.querySelector(".rd-nav-item__label")!.textContent).toBe("Features");
        expect(item.getAttribute("data-label")).toBe("Features");
    });

    it("is there when the sidebar is collapsed, and selecting it never changes the address (444:G23)", async () => {
        const address: string = window.location.href;
        await open(current);
        await click("Collapse sidebar");
        await click("Features");
        expect(window.location.href).toBe(address);
        const marked: Element[] = all(".rd-nav-item[aria-current=\"page\"]");
        expect(marked.map((e) => e.getAttribute("aria-label"))).toEqual(["Features"]);
    });

    it("is in the phone sheet (444:G23)", async () => {
        const width: number = window.innerWidth;
        Object.defineProperty(window, "innerWidth", { configurable: true, value: 400 });
        try {
            await open(current);
            await click("Navigation");
            await click("Features");
            expect(q(".rd-features")).not.toBeNull();
        } finally {
            Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
        }
    });
});

describe("the repository's graph", () => {
    it("shows the chosen repository's graph from one opening", async () => {
        await openFeatures(current);
        expect(asked).toEqual([{ to: "backend", path: FEATURES_PATH, method: "POST", body: { owner: "acme", name: "widgets" } }]);
        expect(all("[data-node]")).toHaveLength(3);
        expect(all("[data-edge]")).toHaveLength(3);
        expect(text()).toContain("Sidebar");
        expect(q("svg.rd-graph").getAttribute("role")).toBe("img");
        expect(q("svg.rd-graph").getAttribute("aria-label")).toBeTruthy();
    });

    it("asks for a build when one is due, says it is being built, and then shows it", async () => {
        let finish: (result: GitHubResult) => void = () => undefined;
        await openFeatures((body) => (body.build ? new Promise<GitHubResult>((done) => (finish = done)) : ok({ state: "build-due" })));
        expect(asked.map((r) => (r.body as { build?: boolean }).build)).toEqual([undefined, true]);
        expect(pageMessage()).toMatch(/being built/);
        await act(async () => finish(ok({ state: "current", graph: GRAPH })));
        await settle();
        expect(all("[data-node]")).toHaveLength(3);
        expect(q(".rd-features__status")).toBeNull();
    });

    it("never shows the graph of the repository the person left", async () => {
        const repo: RepoStore = createRepoStore(WIDGETS);
        let finish: (result: GitHubResult) => void = () => undefined;
        await openFeatures((body) => (body.name === "widgets" ? new Promise<GitHubResult>((done) => (finish = done)) : ok({ state: "current", graph: EMPTY })), repo);
        await act(async () => repo.set(GADGETS));
        await settle();
        await act(async () => finish(ok({ state: "current", graph: GRAPH })));
        await settle();
        expect(all("[data-node]")).toHaveLength(0);
        expect(text()).toContain("Nothing to show yet");
    });
});

describe("the picture and its legend (444:G24)", () => {
    it("draws features as rounded squares and concepts as circles, sized by their links (444:G24)", async () => {
        await openFeatures(current);
        const feature: Element = q("[data-node=\"f1\"]");
        const concept: Element = q("[data-node=\"sidebar\"]");
        expect(feature.tagName.toLowerCase()).toBe("rect");
        expect(Number(feature.getAttribute("rx"))).toBeGreaterThan(0);
        expect(feature.classList.contains("rd-graph__node--feature")).toBe(true);
        expect(concept.tagName.toLowerCase()).toBe("circle");
        expect(concept.classList.contains("rd-graph__node--concept")).toBe(true);
        expect(Number(concept.getAttribute("r"))).toBeCloseTo(4 + 1.6 * Math.sqrt(2));
        expect(Number(feature.getAttribute("width"))).toBeCloseTo(2 * (9 + 1.3 * Math.sqrt(2)));
        expect(Number(q("line.rd-graph__edge[data-link=\"f1 sidebar\"]").getAttribute("stroke-width"))).toBeCloseTo(2.8);
        expect(Number(q("line.rd-graph__edge[data-link=\"f1 client\"]").getAttribute("stroke-width"))).toBe(1);
    });

    it("explains shapes, colors, size and thickness in a legend (444:G24)", async () => {
        await openFeatures(current);
        const legend: string = q(".rd-graph-legend").textContent ?? "";
        for (const words of ["Feature", "Concept", "thicker = more", "Bigger = more links"]) {
            expect(legend).toContain(words);
        }
        expect(q(".rd-graph-legend .rd-graph-legend__mark--feature")).not.toBeNull();
        expect(q(".rd-graph-legend .rd-graph-legend__mark--concept")).not.toBeNull();
    });

    it("gives each kind its own color token in both themes (444:G24)", () => {
        const dir: string = resolve(__dirname, "../../design-system");
        const tokens = JSON.parse(readFileSync(resolve(dir, "tokens.json"), "utf8")) as { color: { tokens: { name: string; value: unknown }[] } };
        const value = (name: string): unknown => tokens.color.tokens.find((t) => t.name === name)?.value;
        expect(value("rd-feature")).toEqual({ light: "#b8470a", dark: "#e0743a" });
        expect(value("rd-concept")).toEqual({ light: "#00809f", dark: "#12a5b5" });
        const generated: string = readFileSync(resolve(dir, "tokens.css"), "utf8");
        expect(generated).toContain("--rd-feature: #e0743a;");
        const css: string = readFileSync(resolve(__dirname, "app.css"), "utf8");
        expect(css).toMatch(/\.rd-graph__node--feature[^{]*\{[^}]*var\(--rd-feature\)/);
        expect(css).toMatch(/\.rd-graph__node--concept[^{]*\{[^}]*var\(--rd-concept\)/);
    });
});

describe("moving around the picture", () => {
    const world = (): string => q(".rd-graph__world").getAttribute("transform")!;
    const pointer = (target: Element, type: string, x: number, y: number): Promise<void> =>
        act(() => void target.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 })));

    it("pans on a background drag, zooms on scroll, and Fit to view brings the graph back", async () => {
        await openFeatures(current);
        const fitted: string = world();
        const svg: Element = q("svg.rd-graph");
        await pointer(svg, "pointerdown", 10, 10);
        await pointer(svg, "pointermove", 60, 40);
        await pointer(svg, "pointerup", 60, 40);
        const panned: string = world();
        expect(panned).not.toBe(fitted);
        await act(() => void svg.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -300, clientX: 20, clientY: 20 })));
        expect(world()).not.toBe(panned);
        // A resize keeps the view the person has moved.
        const moved: string = world();
        await act(() => void window.dispatchEvent(new Event("resize")));
        expect(world()).toBe(moved);
        await click("Fit to view");
        expect(world()).toBe(fitted);
    });

    it("moves the node the person drags, and leaves the view", async () => {
        await openFeatures(current);
        const before: string = world();
        const concept = (): Element => q("[data-node=\"sidebar\"]");
        const at: string = `${concept().getAttribute("cx")} ${concept().getAttribute("cy")}`;
        await pointer(concept(), "pointerdown", 10, 10);
        await pointer(q("svg.rd-graph"), "pointermove", 200, 150);
        await pointer(q("svg.rd-graph"), "pointerup", 200, 150);
        expect(`${concept().getAttribute("cx")} ${concept().getAttribute("cy")}`).not.toBe(at);
        expect(world()).toBe(before);
    });

    it("brightens what the pointed item is linked to and names it", async () => {
        await openFeatures(current);
        expect(q("[data-node=\"f1\"] title").textContent).toBe("Timeline feature (feature, 2 links)");
        expect(q("[data-edge=\"f1 sidebar\"] title").textContent).toBe("Timeline feature – Sidebar: 3 epics");
        expect(q("[data-edge=\"client sidebar\"] title").textContent).toBe("GitHub client – Sidebar: concepts touch");
        await pointer(q("[data-node=\"f1\"]"), "pointermove", 10, 10);
        expect(q("svg.rd-graph").classList.contains("is-dimmed")).toBe(true);
        expect(all(".rd-graph__node.is-on")).toHaveLength(3);
    });
});

describe("no graph to show (444:G27)", () => {
    const states: Record<string, Answer> = {
        building: () => ok({ state: "building" }),
        failed: () => ({ ok: false, kind: "other" }),
        files: () => ok({ state: "missing-file-access" }),
        pulls: () => ok({ state: "missing-pull-request-access" }),
        both: () => ok({ state: "missing-file-access", alsoMissing: "pull-request-access" }),
        nothing: () => ok({ state: "current", graph: EMPTY }),
        noCommit: () => ok({ state: "nothing-to-show" }),
    };
    const messageFor = async (answer: Answer): Promise<string> => {
        await openFeatures(answer);
        const message: string = pageMessage();
        unmount?.();
        unmount = undefined;
        return message;
    };

    it("says something different when being built, failed, missing an access or empty (444:G27)", async () => {
        const messages: string[] = [];
        for (const name of ["building", "failed", "files", "pulls", "nothing"]) {
            messages.push(await messageFor(states[name]!));
        }
        expect(messages.every((m) => m !== "")).toBe(true);
        expect(new Set(messages).size).toBe(messages.length);
        expect(messages[0]).toMatch(/being built/);
        expect(messages[1]).toMatch(/could not be loaded/);
        expect(messages[4]).toMatch(/Nothing to show yet/);
        expect(await messageFor(states.noCommit!)).toMatch(/Nothing to show yet/);
    });

    it("says an organization owner must approve file access before signing in again (444:G2, 444:G27)", async () => {
        await openFeatures(states.files!);
        expect(pageMessage()).toMatch(/files/);
        expect(pageMessage()).toMatch(/organization owner must approve/);
        expect(pageMessage()).toMatch(/sign in again/);
        expect(pageMessage()).not.toMatch(/pull request/i);
    });

    it("keeps file access apart from other failures and shows a kept graph beside it (444:G2)", async () => {
        const messages: string[] = [];
        for (const kind of ["permission", "rate-limit", "network", "other"] as const) {
            messages.push(await messageFor(() => ({ ok: false, kind })));
        }
        expect(messages).not.toContain(await messageFor(states.files!));
        await openFeatures(() => ok({ state: "missing-file-access", graph: GRAPH }));
        expect(pageMessage()).toMatch(/organization owner must approve/);
        expect(all("[data-node]")).toHaveLength(3);
    });

    it("says an owner must approve pull request access, and names both when both lack (444:G48)", async () => {
        await openFeatures(states.pulls!);
        expect(pageMessage()).toMatch(/pull requests/);
        expect(pageMessage()).toMatch(/organization owner must approve/);
        expect(pageMessage()).toMatch(/sign in again/);
        expect(pageMessage()).not.toMatch(/files/);
        unmount!();
        await openFeatures(states.both!);
        expect(pageMessage()).toMatch(/files/);
        expect(pageMessage()).toMatch(/pull requests/);
    });

    it("answers a build refused for access with the access message (444:G48)", async () => {
        await openFeatures((body) => (body.build ? ok({ state: "missing-pull-request-access" }) : ok({ state: "build-due" })));
        expect(pageMessage()).toMatch(/pull requests/);
    });

    it("offers Try again after a failed load, and a failed build, and loads once more (444:G27)", async () => {
        let fail = true;
        await openFeatures((body) => {
            if (!body.build) {
                return ok({ state: "build-due" });
            }
            return fail ? { ok: false, kind: "other" } : ok({ state: "current", graph: GRAPH });
        });
        expect(pageMessage()).toMatch(/could not be loaded/);
        const sent: number = asked.length;
        fail = false;
        await click("Try again");
        expect(asked.length).toBe(sent + 2);
        expect(all("[data-node]")).toHaveLength(3);
    });

    it("treats an answer it cannot read as a failed load (444:G27)", async () => {
        await openFeatures(() => ok({ state: "current", graph: { nodes: "no" } }));
        expect(pageMessage()).toMatch(/could not be loaded/);
    });
});

// Story #448: the page names the commit its graph comes from.
describe("the commit the graph comes from (444:G29)", () => {
    const COMMIT: string = "0f3c9a1d5e7b2c4a6f8e0d1c2b3a4958674f0e1d";
    const graph = { ...GRAPH, commit: COMMIT, builtAt: "2027-01-01T22:30:00Z" };
    const stamp = (): HTMLElement => q<HTMLElement>(".rd-features__stamp");

    // A zone away from UTC, so UTC time shown as local time would fail.
    beforeEach(() => void vi.stubEnv("TZ", "Asia/Kolkata"));
    afterEach(() => void vi.unstubAllEnvs());

    it("shows the short commit id, which opens that commit on GitHub (444:G29)", async () => {
        await openFeatures(() => ok({ state: "current", graph }));
        const link: HTMLAnchorElement = stamp().querySelector("a")!;
        expect(link.textContent).toBe("0f3c9a1");
        expect(link.getAttribute("href")).toBe(`https://github.com/acme/widgets/commit/${COMMIT}`);
        expect(link.getAttribute("target")).toBe("_blank");
    });

    it("shows beside it the date and time the graph was built, in local time (444:G29)", async () => {
        await openFeatures(() => ok({ state: "current", graph }));
        expect(stamp().textContent).toMatch(/Jan 2, 2027, 4:00\sAM/);
        expect(stamp().querySelector("time")!.getAttribute("datetime")).toBe(graph.builtAt);
    });

    it("shows for a kept graph with nothing in it, and beside an access message (444:G29)", async () => {
        await openFeatures(() => ok({ state: "current", graph: EMPTY }));
        expect(stamp().querySelector("a")!.textContent).toBe("abc1234");
        unmount!();
        await openFeatures(() => ok({ state: "missing-file-access", graph }));
        expect(stamp().querySelector("a")!.textContent).toBe("0f3c9a1");
    });

    it("shows no commit while there is no graph (444:G29)", async () => {
        await openFeatures(() => ok({ state: "building" }));
        expect(stamp()).toBeNull();
    });

    it("names and links any commit at any time, in the person's local time (444:G29)", () => {
        let state: number = 448;
        const random = (below: number): number => (state = (state * 48271) % 2147483647) % below;
        for (let run = 0; run < 200; run++) {
            const commit: string = Array.from({ length: 40 }, () => random(16).toString(16)).join("");
            const builtAt: string = new Date(Date.UTC(2020, 0, 1) + random(2_000_000_000) * 100).toISOString();
            expect(shortCommit(commit)).toHaveLength(7);
            expect(commit.startsWith(shortCommit(commit))).toBe(true);
            expect(commitUrl(WIDGETS, commit)).toBe(`${WIDGETS.url}/commit/${commit}`);
            // India is 5 hours 30 minutes ahead of UTC all year.
            const local: Date = new Date(Date.parse(builtAt) + 330 * 60_000);
            const shown: string = builtTime(builtAt).replace(/\s/g, " ");
            const month: string = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ")[local.getUTCMonth()]!;
            const hour: number = local.getUTCHours();
            const minute: string = String(local.getUTCMinutes()).padStart(2, "0");
            expect(shown).toBe(`${month} ${local.getUTCDate()}, ${local.getUTCFullYear()}, ${hour % 12 || 12}:${minute} ${hour < 12 ? "AM" : "PM"}`);
        }
    });
});

describe("All Projects (444:G46)", () => {
    it("shows the prompt to pick one repository and asks for no graph (444:G46)", async () => {
        const repo: RepoStore = createRepoStore(WIDGETS);
        await open(current, repo, { icon: "icon.png" });
        await act(async () => repo.setAllProjects());
        await settle();
        await click("Features");
        expect(q(".rd-pick-prompt").textContent).toContain("Pick a repository");
        expect(q(".rd-features")).toBeNull();
        expect(asked).toEqual([]);
    });
});
