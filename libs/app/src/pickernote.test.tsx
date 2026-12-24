// @vitest-environment jsdom
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubGateway } from "./gateway.ts";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";

const r = (owner: string, name: string): Repo => ({ owner, name, url: `https://github.com/${owner}/${name}` });
const ROWS: Repo[] = [r("acme", "gadgets"), r("acme", "widgets")];
const NOTE: string = "More projects are available. Enable them in Settings.";

// Preferences holding what an earlier visit of "ada" left out.
function prefsLeavingOut(excluded: string[]): PreferenceStore {
    const data: Record<string, unknown> = { excludedProjects: { login: "ada", excluded } };
    return { get: async (k) => data[k], set: async (k, v) => void (data[k] = v) };
}

const gateway: GitHubGateway = {
    async request(request) {
        if (request.path === "/user/installations") {
            return { ok: true, status: 200, body: { total_count: 1, installations: [{ id: 1 }] } };
        }
        if (request.path !== "/user/installations/1/repositories") {
            return { ok: false, kind: "network" };
        }
        return {
            ok: true,
            status: 200,
            body: { total_count: ROWS.length, repositories: ROWS.map((x) => ({ name: x.name, owner: { login: x.owner }, html_url: x.url })) },
        };
    },
};

let root: HTMLElement;
let unmount: (() => void) | undefined;
const flush = (): Promise<void> => act(async () => void (await new Promise((res) => setTimeout(res, 0))));

async function visit(prefs: PreferenceStore): Promise<void> {
    await act(async () => {
        unmount = await mountApp(root, {
            signIn: createSignInController({ status: async () => "ada", signIn: async () => ({ login: "ada" }), signOut: async () => undefined }),
            gateway,
            prefs,
            repo: createRepoStore(null),
            banner: { icon: "i.png" },
        });
    });
    await flush();
    await flush();
}

const crumb = (): HTMLButtonElement => root.querySelector<HTMLButtonElement>(".rd-banner .rd-breadcrumb")!;
const search = (): HTMLInputElement => root.querySelector<HTMLInputElement>(".rd-search-menu input")!;
const note = (): string | null => root.querySelector(".rd-search-menu__note")?.textContent ?? null;
const open = (): Promise<void> | void => act(() => crumb().click());
async function type(text: string): Promise<void> {
    await act(() => {
        search().value = text;
        search().dispatchEvent(new Event("input", { bubbles: true }));
    });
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

describe("the picker says when projects are excluded (story #353)", () => {
    it("says that more projects can be enabled in Settings while one is excluded (AC1)", async () => {
        await visit(prefsLeavingOut(["acme/widgets"]));
        await open();
        expect(note()).toBe(NOTE);
        expect(search().getAttribute("aria-describedby")).toBe(root.querySelector(".rd-search-menu__note")!.id);
    });

    it("shows no message while nothing is excluded (AC2)", async () => {
        await visit(prefsLeavingOut([]));
        await open();
        expect(note()).toBeNull();
        expect(search().hasAttribute("aria-describedby")).toBe(false);
    });

    it("shows no message when the only excluded project is no longer reachable (AC2)", async () => {
        await visit(prefsLeavingOut(["gone/repo"]));
        await open();
        expect(note()).toBeNull();
    });

    it("keeps the message when the typed text matches no project (AC3)", async () => {
        await visit(prefsLeavingOut(["acme/widgets"]));
        await open();
        await type("widgets");
        expect(root.querySelectorAll(".rd-search-menu [role=option]").length).toBe(0);
        expect(note()).toBe(NOTE);
    });

    it("keeps the message when every project is excluded (AC3)", async () => {
        await visit(prefsLeavingOut(["acme/gadgets", "acme/widgets"]));
        await open();
        expect(Array.from(root.querySelectorAll(".rd-search-menu [role=option]"), (o) => o.textContent)).toEqual(["All Projects"]);
        expect(note()).toBe(NOTE);
    });

    it("follows a change made in Settings on the same visit (AC1, AC2)", async () => {
        await visit(prefsLeavingOut([]));
        await act(async () => root.querySelector<HTMLButtonElement>('button[aria-label="Settings"]')!.click());
        await flush();
        const box = (): HTMLInputElement => root.querySelector<HTMLInputElement>(".rd-settings-projects input[type=checkbox]")!;
        await act(() => box().click());
        await open();
        expect(note()).toBe(NOTE);
        await open();
        await act(() => box().click());
        await open();
        expect(note()).toBeNull();
    });
});
