// @vitest-environment jsdom
// Epic #265, story #284: the Cache section of Settings with Refresh now. Names carry 265:G<n>.
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import type { GitHubGateway } from "./gateway.ts";
import type { Repo } from "./repo.tsx";
import type { SavedCopyStore } from "./savedcopy.ts";
import { CacheSettings } from "./cachesettings.tsx";
import { peopleKey, PeopleStoreContext, type PeopleCopy } from "./peoplecopy.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const NOW: number = Date.now();

function memory(): SavedCopyStore & { data: Map<string, unknown> } {
    const data: Map<string, unknown> = new Map();
    return {
        build: "release-1",
        data,
        get: async (k: string) => (data.has(k) ? structuredClone(data.get(k)) : undefined),
        put: async (k: string, v: unknown) => void data.set(k, structuredClone(v)),
        delete: async (k: string) => void data.delete(k),
        keys: async () => [...data.keys()],
        clear: async () => data.clear(),
    };
}

type Mode = "ok" | "down" | "refused";
function github(mode: Mode): GitHubGateway & { requests: GitHubRequest[] } {
    const requests: GitHubRequest[] = [];
    return {
        requests,
        async request(request: GitHubRequest): Promise<GitHubResult> {
            requests.push(request);
            if (mode === "down") {
                return { ok: false, kind: "network" };
            }
            if (mode === "refused") {
                return { ok: false, kind: "permission" };
            }
            const body = request.body as { query: string };
            if (body.query.includes("collaborators")) {
                return {
                    ok: true,
                    status: 200,
                    body: { data: { repository: { owner: { __typename: "User" }, collaborators: { pageInfo: { hasNextPage: false }, nodes: [{ databaseId: 1, login: "new-ada", name: "Ada" }] } } } },
                };
            }
            return { ok: true, status: 200, body: { data: { organization: { teams: { pageInfo: { hasNextPage: false }, nodes: [] } } } } };
        },
    };
}

const copyFor = (repo: Repo, handle: string): PeopleCopy => ({
    v: 1,
    login: "ada",
    repo: peopleKey("ada", repo),
    readAt: NOW - 5 * 24 * 60 * 60 * 1000,
    usedAt: NOW - 5 * 24 * 60 * 60 * 1000,
    teamsMissing: false,
    entries: [{ kind: "person", id: 99, handle, name: "Old" }],
});

let root: HTMLElement;
beforeEach(() => {
    root = document.createElement("div");
    document.body.append(root);
});
afterEach(() => {
    render(null, root);
    root.remove();
});

async function open(store: SavedCopyStore, gateway: GitHubGateway | undefined, repo: Repo | undefined): Promise<void> {
    await act(async () => {
        render(
            <PeopleStoreContext.Provider value={store}>
                <CacheSettings gateway={gateway} login="ada" repo={repo} />
            </PeopleStoreContext.Provider>,
            root,
        );
    });
}
const button = (): HTMLButtonElement => root.querySelector<HTMLButtonElement>("button")!;
async function press(): Promise<void> {
    await act(async () => {
        button().click();
        await new Promise((r) => setTimeout(r, 0));
    });
}
const stored = (store: ReturnType<typeof memory>, repo: Repo): PeopleCopy => store.data.get(peopleKey("ada", repo)) as PeopleCopy;

describe("Refresh now replaces only the current repository's copy, and only after a full answer (265:G32)", () => {
    it("replaces the current repository's copy and leaves another repository's copy alone", async () => {
        const store = memory();
        const other: Repo = { owner: "acme", name: "gadgets", url: "https://github.com/acme/gadgets" };
        await store.put(peopleKey("ada", WIDGETS), copyFor(WIDGETS, "old"));
        await store.put(peopleKey("ada", other), copyFor(other, "elsewhere"));
        await open(store, github("ok"), WIDGETS);
        await press();
        expect(stored(store, WIDGETS).entries.map((e) => e.handle)).toEqual(["new-ada"]);
        expect(stored(store, other).entries.map((e) => e.handle)).toEqual(["elsewhere"]);
        expect(root.textContent).toContain("Refreshed");
    });

    it("holds for any set of other copies (property)", async () => {
        let x: number = 11;
        const rand = (): number => (x = (x * 1664525 + 1013904223) % 4294967296) / 4294967296;
        for (let round = 0; round < 15; round++) {
            const store = memory();
            const others: Repo[] = Array.from({ length: Math.floor(rand() * 4) }, (_, i) => ({ owner: "acme", name: `r${round}-${i}`, url: `https://github.com/acme/r${round}-${i}` }));
            for (const o of others) {
                await store.put(peopleKey("ada", o), copyFor(o, `keep-${o.name}`));
            }
            const had: boolean = rand() < 0.5;
            if (had) {
                await store.put(peopleKey("ada", WIDGETS), copyFor(WIDGETS, "old"));
            }
            render(null, root);
            await open(store, github("ok"), WIDGETS);
            await press();
            expect(stored(store, WIDGETS).entries.map((e) => e.handle)).toEqual(["new-ada"]);
            for (const o of others) {
                expect(stored(store, o).entries[0]!.handle).toBe(`keep-${o.name}`);
            }
        }
    });

    it("changes nothing in the copy before GitHub has answered in full", async () => {
        const store = memory();
        await store.put(peopleKey("ada", WIDGETS), copyFor(WIDGETS, "old"));
        let release: () => void = () => undefined;
        const hold = new Promise<void>((r) => (release = r));
        const slow: GitHubGateway = { request: async (q) => (await hold, github("ok").request(q)) };
        await open(store, slow, WIDGETS);
        await act(async () => void button().click());
        expect(stored(store, WIDGETS).entries[0]!.handle).toBe("old");
        expect(button().disabled).toBe(true);
        await act(async () => {
            release();
            await new Promise((r) => setTimeout(r, 0));
        });
        expect(stored(store, WIDGETS).entries[0]!.handle).toBe("new-ada");
    });
});

describe("a Refresh now that GitHub does not answer or refuses says so and the old copy stays (265:G33, 265:G25)", () => {
    for (const mode of ["down", "refused"] as const) {
        it(`keeps the old copy when GitHub is ${mode}`, async () => {
            const store = memory();
            await store.put(peopleKey("ada", WIDGETS), copyFor(WIDGETS, "old"));
            const before: unknown = structuredClone(store.data.get(peopleKey("ada", WIDGETS)));
            await open(store, github(mode), WIDGETS);
            await press();
            expect(root.querySelector("[role=alert]")?.textContent).toMatch(/Could not refresh/);
            expect(store.data.get(peopleKey("ada", WIDGETS))).toEqual(before);
            expect(button().disabled).toBe(false);
        });
    }
});

describe("the Cache section names the repository and says the data stays in this browser (265:G34)", () => {
    it("names the current repository, says this browser only, and offers Refresh now", async () => {
        await open(memory(), github("ok"), WIDGETS);
        expect(root.querySelector("h2")?.textContent).toBe("Cache");
        expect(root.textContent).toContain("Raiden saves some GitHub data in this browser for the current repository, acme/widgets.");
        expect(root.textContent).toMatch(/saved in this browser only/);
        expect(button().textContent).toBe("Refresh now");
    });

    it("disables the button when there is no current repository", async () => {
        await open(memory(), undefined, undefined);
        expect(button().disabled).toBe(true);
    });
});

describe("no read in this epic, Refresh now included, sends a write (265:G31)", () => {
    it("sends only GitHub reads, and nothing to Raiden's backend", async () => {
        const store = memory();
        const gateway = github("ok");
        await open(store, gateway, WIDGETS);
        await press();
        expect(gateway.requests.length).toBeGreaterThan(0);
        for (const request of gateway.requests) {
            expect(request.path).toBe("/graphql");
            expect(JSON.stringify(request.body)).not.toMatch(/mutation/);
        }
    });
});
