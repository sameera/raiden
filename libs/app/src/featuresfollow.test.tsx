// @vitest-environment jsdom
// Story #449 (epic #444): the Features page follows distill merges. It shows the earlier graph
// while a newer one is built, and replaces it in place.
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { FEATURE_MESSAGES, FeaturesPage } from "./features.tsx";
import type { GitHubGateway } from "./gateway.ts";
import { createRepoStore, RepoContext, type Repo, type RepoStore } from "./repo.tsx";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const GADGETS: Repo = { owner: "acme", name: "gadgets", url: "https://github.com/acme/gadgets" };

const node = (id: string, title: string = id) => ({ id, type: "concept", title, aliases: [], summary: "" });
const graph = (commit: string, ids: string[]) => ({
    commit,
    builtAt: "2027-01-01T10:00:00Z",
    nodes: ids.map((id) => node(id)),
    edges: ids.slice(1).map((id) => ({ s: ids[0]!, t: id })),
    epics: {},
});
const OLD = graph("aaaaaaa111", ["sidebar", "client"]);
const NEW = graph("bbbbbbb222", ["sidebar", "client", "timeline"]);

interface Body {
    owner: string;
    name: string;
    build?: boolean;
}
type Answer = (body: Body) => GitHubResult | Promise<GitHubResult>;

const ok = (body: unknown): GitHubResult => ({ ok: true, status: 200, body });
const BROKEN: GitHubResult = { ok: false, kind: "other" };

let root: HTMLElement;
let asked: Body[];

const advance = (ms: number): Promise<void> =>
    act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
    });
// Lets answers arrive and the picture be placed, without reaching the next question.
const settle = async (): Promise<void> => {
    for (let i = 0; i < 8; i++) {
        await advance(1);
    }
};

const q = <T extends Element = Element>(selector: string): T => root.querySelector(selector) as T;
const message = (): string => q(".rd-features__status")?.textContent ?? "";
const commit = (): string => q(".rd-features__stamp a")?.textContent ?? "";
const items = (): string[] => [...root.querySelectorAll("[data-node]")].map((e) => e.getAttribute("data-node")!);
const builds = (): number => asked.filter((b) => b.build).length;

function gatewayFor(answer: Answer): GitHubGateway {
    return {
        async request(request: GitHubRequest): Promise<GitHubResult> {
            const body = request.body as Body;
            asked.push(body);
            return answer(body);
        },
    };
}

async function show(gateway: GitHubGateway, repo: RepoStore = createRepoStore(WIDGETS), login: string = "ada", next?: Repo): Promise<void> {
    await act(() => {
        if (next) {
            repo.set(next);
        }
        render(
            <RepoContext.Provider value={repo}>
                <FeaturesPage live={{ gateway, login }} />
            </RepoContext.Provider>,
            root,
        );
    });
    await settle();
}

const leave = (): Promise<void> => act(() => render(null, root));

// A gateway whose answers the test gives when it chooses.
function held(): { answer: Answer; give: (index: number, result: GitHubResult) => Promise<void> } {
    const waiting: ((result: GitHubResult) => void)[] = [];
    return {
        answer: () => new Promise<GitHubResult>((done) => void waiting.push(done)),
        give: async (index, result) => {
            await act(async () => waiting[index]!(result));
            await settle();
        },
    };
}

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    asked = [];
    root = document.createElement("div");
    document.body.appendChild(root);
});
afterEach(async () => {
    await leave();
    root.remove();
    vi.useRealTimers();
});

describe("while a newer graph is built", () => {
    it("keeps the earlier graph with its commit, says a newer one is being built, and then shows it (444:G22, 444:G27)", async () => {
        const github = held();
        await show(gatewayFor(github.answer));
        await github.give(0, ok({ state: "build-due", graph: OLD }));
        expect(message()).toBe(FEATURE_MESSAGES.newerBuilding);
        expect(message()).not.toBe(FEATURE_MESSAGES.building);
        expect(commit()).toBe("aaaaaaa");
        expect(items()).toEqual(["sidebar", "client"]);
        await github.give(1, ok({ state: "current", graph: NEW }));
        expect(commit()).toBe("bbbbbbb");
        expect(items()).toEqual(["sidebar", "client", "timeline"]);
        expect(q(".rd-features__status")).toBeNull();
    });

    it("keeps the earlier graph when the build fails, says so, and the next opening tries again (444:G21, 444:G27)", async () => {
        const answer: Answer = (body) => (body.build ? BROKEN : ok({ state: "build-due", graph: OLD }));
        await show(gatewayFor(answer));
        expect(message()).toBe(FEATURE_MESSAGES.newerFailed);
        expect(commit()).toBe("aaaaaaa");
        expect(items()).toHaveLength(2);
        await advance(60_000);
        expect(builds()).toBe(1);
        await leave();
        await show(gatewayFor(answer));
        expect(builds()).toBe(2);
    });

    it("says which of the check and the build failed, and names a missing access (444:G21, 444:G2, 444:G48)", async () => {
        const answers: [string, Answer][] = [
            ["check", () => ok({ state: "check-failed", graph: OLD })],
            ["check", () => ok({ state: "missing-file-access", graph: OLD })],
            ["check", () => ok({ state: "missing-pull-request-access", graph: OLD })],
            ["build", (body) => (body.build ? BROKEN : ok({ state: "build-due", graph: OLD }))],
            ["build", (body) => ok(body.build ? { state: "missing-file-access", graph: OLD } : { state: "build-due", graph: OLD })],
            ["build", (body) => ok(body.build ? { state: "missing-file-access", alsoMissing: "pull-request-access", graph: OLD } : { state: "build-due", graph: OLD })],
        ];
        const seen: string[] = [];
        for (const [failed, answer] of answers) {
            await show(gatewayFor(answer));
            expect(commit()).toBe("aaaaaaa");
            expect(message()).toContain(failed === "check" ? "could not check" : "could not be built");
            expect(message()).not.toContain(failed === "check" ? "could not be built" : "could not check");
            seen.push(message());
            await leave();
        }
        expect(new Set(seen).size).toBe(answers.length);
        expect(seen[1]).toMatch(/files.*organization owner must approve/);
        expect(seen[2]).toMatch(/pull requests.*organization owner must approve/);
        expect(seen[5]).toMatch(/files and pull requests/);
    });
});

describe("an empty graph beside another message (444:G27)", () => {
    it("also says that there is nothing to show yet (444:G27)", async () => {
        const empty = graph("ccccccc333", []);
        const answer: { now: GitHubResult } = { now: ok({ state: "check-failed", graph: empty }) };
        await show(gatewayFor(() => answer.now));
        expect(message()).toBe("Raiden could not check for a newer graph. The next opening tries again. Nothing to show yet.");
        await leave();
        await show(gatewayFor((body) => (body.build ? ok({ state: "nothing-to-show" }) : ok({ state: "build-due", graph: empty }))));
        expect(message()).toBe("Nothing to show yet.");
        await leave();
        answer.now = ok({ state: "current", graph: empty });
        await show(gatewayFor(() => answer.now));
        expect(message()).toBe("Nothing to show yet. This page updates after the next distill merge.");
    });
});

describe("waiting for another person's build", () => {
    // Answers "being built" a number of times, then the last answer.
    const other = (times: number, last: GitHubResult, earlier?: typeof OLD): Answer => {
        let n: number = 0;
        return () => (n++ < times ? ok({ state: "building", graph: earlier }) : last);
    };

    it("asks for the state every 3 seconds, without building, and shows the new graph (444:G22)", async () => {
        await show(gatewayFor(other(3, ok({ state: "current", graph: NEW }), OLD)));
        expect(message()).toBe(FEATURE_MESSAGES.newerBuilding);
        expect(q(".rd-features__spinner")).not.toBeNull();
        expect(commit()).toBe("aaaaaaa");
        await advance(2000);
        expect(asked).toHaveLength(1);
        await advance(1000);
        expect(asked).toHaveLength(2);
        await advance(6000);
        await settle();
        expect(asked).toHaveLength(4);
        expect(commit()).toBe("bbbbbbb");
        expect(q(".rd-features__spinner")).toBeNull();
        await advance(30_000);
        expect(asked).toHaveLength(4);
        expect(builds()).toBe(0);
    });

    it("waits too when its own build finds another one running (444:G22)", async () => {
        let opened: number = 0;
        await show(gatewayFor((body) => (body.build ? ok({ state: "building" }) : ok(opened++ ? { state: "current", graph: NEW } : { state: "build-due" }))));
        expect(message()).toBe(FEATURE_MESSAGES.building);
        expect(q(".rd-features__spinner")).not.toBeNull();
        await advance(3000);
        await settle();
        expect(commit()).toBe("bbbbbbb");
        expect(builds()).toBe(1);
    });

    it("says when that build failed, and starts none itself (444:G21, 444:G27)", async () => {
        await show(gatewayFor(other(1, ok({ state: "build-due", graph: OLD }), OLD)));
        await advance(3000);
        expect(message()).toBe(FEATURE_MESSAGES.newerFailed);
        expect(commit()).toBe("aaaaaaa");
        await leave();
        await show(gatewayFor(other(1, ok({ state: "build-due" }))));
        await advance(3000);
        expect(message()).toBe(FEATURE_MESSAGES.failed);
        await advance(30_000);
        expect(builds()).toBe(0);
    });

    it("keeps the earlier graph when it cannot ask again (444:G21)", async () => {
        await show(gatewayFor(other(1, BROKEN, OLD)));
        await advance(3000);
        expect(message()).toBe(FEATURE_MESSAGES.checkFailed);
        expect(commit()).toBe("aaaaaaa");
        await advance(30_000);
        expect(asked).toHaveLength(2);
    });

    it("stops asking once the person leaves the page", async () => {
        await show(gatewayFor(() => ok({ state: "building" })));
        await leave();
        await advance(30_000);
        expect(asked).toHaveLength(1);
    });
});

describe("the graph lives in page memory (444:G30)", () => {
    const forRepo = (body: Body) => graph(`${body.name}0000`, [body.name]);

    it("never shows a graph that arrives for an earlier repository or person, and stores none (444:G30)", async () => {
        const stored = vi.spyOn(Storage.prototype, "setItem");
        let state: number = 449;
        const random = (below: number): number => (state = (state * 48271) % 2147483647) % below;
        for (let run = 0; run < 25; run++) {
            const github = held();
            const gateway: GitHubGateway = gatewayFor(github.answer);
            const repo: RepoStore = createRepoStore(WIDGETS);
            asked = [];
            const people: string[] = ["ada", "bo"];
            let login: string = "ada";
            await show(gateway, repo, login);
            for (let step = 0; step < 3; step++) {
                login = people[random(2)]!;
                await show(gateway, repo, login, random(2) ? WIDGETS : GADGETS);
            }
            // Only the last question's answer may show, in whatever order they arrive.
            const last: number = asked.length - 1;
            const order: number[] = asked.map((_, i) => i).sort(() => random(3) - 1);
            let arrived: boolean = false;
            for (const i of order) {
                await github.give(i, ok({ state: "current", graph: forRepo(asked[i]!) }));
                arrived ||= i === last;
                expect(items()).toEqual(arrived ? [repo.get()!.name] : []);
            }
            await leave();
        }
        expect(stored).not.toHaveBeenCalled();
        stored.mockRestore();
    });

    it("drops the graph on a repository change, and does not bring it back on return (444:G30)", async () => {
        const github = held();
        const gateway: GitHubGateway = gatewayFor(github.answer);
        const repo: RepoStore = createRepoStore(WIDGETS);
        await show(gateway, repo);
        await github.give(0, ok({ state: "current", graph: OLD }));
        await act(() => repo.set(GADGETS));
        expect(items()).toEqual([]);
        await act(() => repo.set(WIDGETS));
        await settle();
        expect(items()).toEqual([]);
        expect(commit()).toBe("");
        expect(message()).toBe(FEATURE_MESSAGES.loading);
    });
});

describe("a newer graph on an open page (444:G31)", () => {
    const pointer = (target: Element, type: string, x: number, y: number): Promise<void> =>
        act(() => void target.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 })));
    const world = (): string => q(".rd-graph__world").getAttribute("transform")!;
    const at = (id: string): [number, number] => [Number(q(`[data-node="${id}"]`).getAttribute("cx")), Number(q(`[data-node="${id}"]`).getAttribute("cy"))];

    it("keeps the picture and the view the person has moved (444:G31)", async () => {
        const github = held();
        await show(gatewayFor(github.answer));
        await github.give(0, ok({ state: "build-due", graph: OLD }));
        const picture: Element = q("svg.rd-graph");
        await pointer(picture, "pointerdown", 10, 10);
        await pointer(picture, "pointermove", 90, 70);
        await pointer(picture, "pointerup", 90, 70);
        const moved: string = world();
        await github.give(1, ok({ state: "current", graph: NEW }));
        expect(items()).toHaveLength(3);
        expect(q("svg.rd-graph")).toBe(picture);
        expect(world()).toBe(moved);
    });

    it("leaves the picture as it is when the graph has not changed (444:G31)", async () => {
        const github = held();
        await show(gatewayFor(github.answer));
        await github.give(0, ok({ state: "build-due", graph: OLD }));
        await pointer(q("[data-node=\"client\"]"), "pointerdown", 10, 10);
        await pointer(q("svg.rd-graph"), "pointermove", 300, 200);
        await pointer(q("svg.rd-graph"), "pointerup", 300, 200);
        const placed: [number, number] = at("client");
        await github.give(1, ok({ state: "current", graph: { ...OLD } }));
        expect(at("client")).toEqual(placed);
    });
});
