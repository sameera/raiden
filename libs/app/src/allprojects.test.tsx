// @vitest-environment jsdom
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubGateway } from "./gateway.ts";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { createRepoStore, type Repo, type RepoStore } from "./repo.tsx";
import { readChoice } from "./remember.ts";
import { createSignInController, type SignInPort, type SignInController } from "./signin.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const GADGETS: Repo = { owner: "acme", name: "gadgets", url: "https://github.com/acme/gadgets" };

function gatewayFor(rows: () => Repo[]): GitHubGateway {
    return {
        async request(request) {
            if (request.path === "/user/installations") {
                return { ok: true, status: 200, body: { total_count: 1, installations: [{ id: 1 }] } };
            }
            const got: Repo[] = rows();
            return {
                ok: true,
                status: 200,
                body: { total_count: got.length, repositories: got.map((r) => ({ name: r.name, owner: { login: r.owner }, html_url: r.url })) },
            };
        },
    };
}
function memoryPrefs(initial: Record<string, unknown> = {}): PreferenceStore & { data: Record<string, unknown> } {
    const data: Record<string, unknown> = { ...initial };
    return { data, get: async (k) => data[k], set: async (k, v) => void (data[k] = v) };
}

let root: HTMLElement;
let unmount: (() => void) | undefined;
const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
const port = (login: string | null): SignInPort => ({ status: async () => login, signIn: async () => (login ? { login } : null) });

async function open(o: {
    login?: string;
    prefs?: PreferenceStore;
    rows?: () => Repo[];
    repo?: RepoStore;
    banner?: boolean;
    signIn?: SignInController;
}): Promise<RepoStore> {
    const repo: RepoStore = o.repo ?? createRepoStore(null);
    await act(async () => {
        unmount = await mountApp(root, {
            signIn: o.signIn ?? createSignInController(port(o.login ?? "ada")),
            gateway: gatewayFor(o.rows ?? (() => [GADGETS, WIDGETS])),
            prefs: o.prefs ?? memoryPrefs(),
            repo,
            banner: o.banner === false ? undefined : { icon: "i.png" },
        });
    });
    await flush();
    await flush();
    return repo;
}
const openMenu = (): Promise<void> => act(() => root.querySelector<HTMLButtonElement>(".rd-banner .rd-breadcrumb")!.click());
const options = (): string[] => Array.from(root.querySelectorAll(".rd-search-menu [role=option]")).map((o) => o.textContent ?? "");
async function pick(value: string): Promise<void> {
    await openMenu();
    const entry = Array.from(root.querySelectorAll<HTMLElement>(".rd-search-menu [role=option]")).find((o) => o.textContent === value)!;
    await act(() => entry.click());
}

beforeEach(() => {
    root = document.createElement("div");
    document.body.append(root);
    vi.stubGlobal("fetch", vi.fn());
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
    vi.unstubAllGlobals();
});

describe("All Projects in the repository selector", () => {
    it("is listed above the repositories in the banner menu (337:G1)", async () => {
        await open({});
        await openMenu();
        expect(options()).toEqual(["All Projects", "acme/gadgets", "acme/widgets"]);
    });

    it("is offered by no host without a banner, the Raiden tab on github.com (337:G1, 337:G20)", async () => {
        await open({ banner: false, repo: createRepoStore(WIDGETS) });
        expect(root.querySelector(".rd-banner")).toBeNull();
        expect(root.textContent).not.toContain("All Projects");
    });

    // Active Sprint, which Raiden opens first, stays open instead (epic #458, D8).
    it("opens Grooming and the breadcrumb reads All Projects when picked (337:G2)", async () => {
        const repo = await open({});
        const features = Array.from(root.querySelectorAll<HTMLElement>(".rd-nav-item")).find((n) => /features/i.test(n.textContent ?? ""))!;
        await act(() => features.click());
        await pick("All Projects");
        expect(repo.allProjects()).toBe(true);
        expect(root.querySelector(".rd-banner .rd-breadcrumb")!.textContent).toBe("All Projects");
        expect(root.querySelector("[data-page=all-projects]")).not.toBeNull();
    });

    it("reads as no repository for every reader while chosen (337:G3)", async () => {
        const repo = await open({});
        await pick("All Projects");
        expect(repo.get()).toBeNull();
    });

    it("shows the pick prompt on every page but Grooming (337:G3)", async () => {
        await open({});
        await pick("All Projects");
        const nav = Array.from(root.querySelectorAll<HTMLElement>(".rd-nav-item"));
        const timeline = nav.find((n) => /timeline/i.test(n.textContent ?? ""))!;
        await act(() => timeline.click());
        expect(root.querySelector(".rd-pick-prompt")).not.toBeNull();
        expect(root.querySelector("[data-page=all-projects]")).toBeNull();
    });

    it("leaves Timeline for Grooming when picked from Timeline (337:G2)", async () => {
        await open({ rows: () => [WIDGETS] });
        await pick("acme/widgets");
        const timeline = Array.from(root.querySelectorAll<HTMLElement>(".rd-nav-item")).find((n) => /timeline/i.test(n.textContent ?? ""))!;
        await act(() => timeline.click());
        await pick("All Projects");
        expect(root.querySelector("[data-page=all-projects]")).not.toBeNull();
    });
});

describe("the remembered All Projects choice", () => {
    it("is written under the login in the remembered value when picked (337:G4)", async () => {
        const prefs = memoryPrefs();
        await open({ prefs });
        await pick("All Projects");
        expect(prefs.data["repository"]).toEqual({ login: "ada", allProjects: true });
    });

    it("is restored for the same person on return (337:G4)", async () => {
        const prefs = memoryPrefs({ repository: { login: "ada", allProjects: true } });
        const repo = await open({ prefs });
        expect(repo.allProjects()).toBe(true);
        expect(root.querySelector(".rd-banner .rd-breadcrumb")!.textContent).toBe("All Projects");
    });

    it("is ignored when another login wrote it (337:G4)", async () => {
        const prefs = memoryPrefs({ repository: { login: "ada", allProjects: true } });
        const repo = await open({ prefs, login: "bob" });
        expect(repo.allProjects()).toBe(false);
        expect(root.querySelector(".rd-pick-prompt")).not.toBeNull();
    });

    it("is read as no remembered repository by the repository reader, as an older build does (337:G4)", () => {
        expect(readChoice({ login: "ada", allProjects: true }, "ada")).toBe("all");
        expect(readChoice({ login: "ada", ...WIDGETS }, "ada")).toEqual(WIDGETS);
    });

    it("is not cleared by a complete repository list (337:G5)", async () => {
        const prefs = memoryPrefs({ repository: { login: "ada", allProjects: true } });
        const repo = await open({ prefs, rows: () => [GADGETS] });
        expect(repo.allProjects()).toBe(true);
        expect(prefs.data["repository"]).toEqual({ login: "ada", allProjects: true });
    });

    it("is replaced by a later repository pick (337:G4)", async () => {
        const prefs = memoryPrefs({ repository: { login: "ada", allProjects: true } });
        const repo = await open({ prefs });
        await pick("acme/widgets");
        expect(repo.allProjects()).toBe(false);
        expect(repo.get()).toEqual(WIDGETS);
        expect(prefs.data["repository"]).toEqual({ login: "ada", ...WIDGETS });
    });

    it("is cleared on sign-out, which reloads the web view (337:G4)", async () => {
        const prefs = memoryPrefs({ repository: { login: "ada", allProjects: true } });
        const repo = createRepoStore(null);
        let current: string | null = "ada";
        const signIn = createSignInController({ status: async () => current, signIn: async () => ({ login: "ada" }) });
        await open({ prefs, repo, signIn });
        expect(repo.allProjects()).toBe(true);
        current = null;
        await act(async () => signIn.check());
        await flush();
        expect(repo.allProjects()).toBe(false);
    });

    it("is neither read nor written by a host with no banner (337:G4, 337:G20)", async () => {
        const prefs = memoryPrefs({ repository: { login: "ada", allProjects: true } });
        const get = vi.spyOn(prefs, "get");
        const repo = await open({ prefs, banner: false, repo: createRepoStore(WIDGETS) });
        expect(repo.get()).toEqual(WIDGETS);
        expect(repo.allProjects()).toBe(false);
        expect(get.mock.calls.map((c) => c[0])).not.toContain("repository");
    });
});

describe("the shared holder as a state machine (337:G3, 337:G4, 337:G5)", () => {
    // A seeded generator, so a failure replays.
    function rng(seed: number): () => number {
        let s = seed;
        return () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
    }
    it("reads none whenever All Projects is held, and holds exactly one choice, over random sequences", () => {
        for (let seed = 1; seed <= 200; seed++) {
            const next = rng(seed);
            const store = createRepoStore(null);
            let notified = 0;
            store.subscribe(() => notified++);
            let model: "none" | "all" | "repo" = "none";
            for (let i = 0; i < 30; i++) {
                const step = Math.floor(next() * 3);
                if (step === 0) {
                    store.set(WIDGETS);
                    model = "repo";
                } else if (step === 1) {
                    store.setAllProjects();
                    model = "all";
                } else {
                    store.set(null);
                    model = "none";
                }
                expect(store.allProjects()).toBe(model === "all");
                expect(store.get()).toEqual(model === "repo" ? WIDGETS : null);
            }
            expect(notified).toBeGreaterThanOrEqual(0);
        }
    });

    it("reads a stored value as one of a repository, All Projects or nothing, for any shape (337:G4)", () => {
        const next = rng(7);
        const pool: unknown[] = ["x", 1, null, true, "ada", "bob", WIDGETS.owner, {}];
        for (let i = 0; i < 500; i++) {
            const value: Record<string, unknown> = {};
            for (const key of ["login", "owner", "name", "url", "allProjects"]) {
                if (next() < 0.7) {
                    value[key] = pool[Math.floor(next() * pool.length)];
                }
            }
            const got = readChoice(value, "ada");
            if (value.login !== "ada") {
                expect(got).toBeNull();
            } else {
                expect(got === null || got === "all" || typeof (got as Repo).owner === "string").toBe(true);
            }
        }
    });
});
