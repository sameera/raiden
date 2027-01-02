// @vitest-environment jsdom
// Epic #291, story #292: the red banner offers a lead of a personal repository one click to manage
// the project in Raiden (D1, D2, D3).
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, type FakeGitHub, type FakeSync } from "./testing/fakegraph.ts";
import { SWITCH_PATH, warningKind, type WarningFacts } from "./raidenproject.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const raidenSprint = { id: "raiden:1", field: "", iteration: "", name: "Old", start: "2026-09-01", end: "2026-09-14", origin: "raiden" };

let root: HTMLElement;
let unmount: (() => void) | undefined;
let prefs: PreferenceStore;
const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
async function settle(): Promise<void> {
    for (let i = 0; i < 8; i++) {
        await flush();
    }
}

beforeEach(() => {
    root = document.createElement("div");
    document.body.appendChild(root);
    const stored: Record<string, unknown> = showAllBands();
    prefs = { get: async (k: string) => stored[k], set: async (k: string, v: unknown) => void (stored[k] = v) };
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
});

async function open(gateway: FakeGitHub, login = "ada"): Promise<void> {
    unmount?.();
    root.innerHTML = "";
    await act(async () => {
        unmount = await mountApp(root, {
            initialPage: "grooming",
            prefs,
            signIn: createSignInController({ status: async () => login, signIn: async () => ({ login }) }),
            gateway,
            repo: createRepoStore(WIDGETS),
        });
    });
    await settle();
}

function live(sync: FakeSync = {}, rest: Partial<Parameters<typeof fakeGitHub>[0]> = {}): FakeGitHub {
    return fakeGitHub({
        issues: [{ n: 1, title: "One" }],
        sync: { source: null, sprints: [], milestones: [], mayEdit: true, ownerUser: true, ...sync },
        ...rest,
    });
}

const $ = <T extends Element>(sel: string): T | null => root.querySelector<T>(sel);
const warning = (): HTMLElement | null => $<HTMLElement>(".rd-bands__sync-warning");
const button = (): HTMLButtonElement | null => $<HTMLButtonElement>(".rd-bands__sync-warning button");
const switches = (g: FakeGitHub): GitHubRequest[] => g.backend.filter((r) => r.path === SWITCH_PATH);
const click = async (): Promise<void> => {
    await act(async () => void button()!.click());
    await settle();
};

describe("the banner and its button", () => {
    it("shows the button to a lead of a personal repository that has no sprint yet (291:G5, 291:G7)", async () => {
        await open(live());
        expect(warning()).not.toBeNull();
        expect(button()?.textContent).toMatch(/manage .*in raiden/i);
        expect(warning()?.textContent).toContain("GitHub iteration updates are unavailable.");
    });

    it("says beside the button that sprint changes stay in Raiden and that there is no way back (291:G5)", async () => {
        await open(live());
        const text: string = warning()?.textContent ?? "";
        expect(text).toMatch(/not (be )?sent to GitHub/);
        expect(text).toMatch(/no way back/);
    });

    it("shows the banner without a button to a person without the role, and sends nothing (291:G5, 291:G7)", async () => {
        const gateway = live({ mayEdit: false });
        await open(gateway);
        expect(warning()).not.toBeNull();
        expect(button()).toBeNull();
        expect(switches(gateway)).toEqual([]);
    });

    it("shows no button on an organization repository and keeps today's rule for its banner (291:G5, 291:G30)", async () => {
        const none = live({ ownerUser: false });
        await open(none);
        expect(warning()).toBeNull();
        const withSprint = live({ ownerUser: false, sprints: [raidenSprint] });
        await open(withSprint);
        expect(warning()?.textContent).toContain("GitHub iteration updates are unavailable.");
        expect(button()).toBeNull();
    });

    it("shows no banner when a readable iteration project exists (291:G7)", async () => {
        await open(live({ source: { project: "P", field: "F" } }));
        expect(warning()).toBeNull();
    });
});

describe("the click", () => {
    it("puts the repository on a Raiden Project with one request, removes the banner, and holds after a reload and for a teammate (291:G1, 291:G9)", async () => {
        const gateway = live();
        await open(gateway);
        await click();
        expect(switches(gateway)).toHaveLength(1);
        expect(switches(gateway)[0]!.body).toEqual({ owner: "acme", name: "widgets" });
        expect(warning()).toBeNull();
        await open(gateway);
        expect(warning()).toBeNull();
        await open(gateway, "bob");
        expect(warning()).toBeNull();
    });

    it("stays on while the switch saves, so a second click sends nothing more (291:G3)", async () => {
        let release: (r: GitHubResult | undefined) => void = () => undefined;
        const gateway = live({}, { switch: () => new Promise<GitHubResult | undefined>((resolve) => (release = resolve)) });
        await open(gateway);
        await act(async () => void button()!.click());
        expect(button()?.disabled).toBe(true);
        await act(async () => void button()!.click());
        expect(switches(gateway)).toHaveLength(1);
        await act(async () => release(undefined));
        await settle();
        expect(warning()).toBeNull();
    });

    it("keeps the banner on a failure, names one fixed cause without GitHub's text, and lets the lead try again (291:G8)", async () => {
        let refuse = true;
        const gateway = live(
            {},
            {
                switch: () =>
                    refuse ? ({ ok: false, kind: "permission", status: 403, reason: "not-switchable", message: "Resource not accessible SECRET" } as unknown as GitHubResult) : undefined,
            },
        );
        await open(gateway);
        await click();
        expect(warning()).not.toBeNull();
        expect(warning()?.textContent).toContain("Raiden could not switch");
        expect(warning()?.textContent).not.toContain("SECRET");
        expect(button()?.disabled).toBe(false);
        refuse = false;
        await click();
        expect(switches(gateway)).toHaveLength(2);
        expect(warning()).toBeNull();
    });

    it("keeps the banner when the backend cannot be reached (291:G8)", async () => {
        const gateway = live({}, { switch: () => ({ ok: false, kind: "network" }) as unknown as GitHubResult });
        await open(gateway);
        await click();
        expect(warning()).not.toBeNull();
        expect(button()?.disabled).toBe(false);
    });
});

// The whole banner rule as one pure function, checked over every combination of its facts
// (291:G5, 291:G7, 291:G9, 291:G30).
describe("the banner rule over every combination of facts", () => {
    const bools: boolean[] = [false, true];
    const sources = [null, { project: "P", field: "F" }];
    const all: WarningFacts[] = [];
    for (const source of sources) {
        for (const ownerUser of bools) {
            for (const onRaiden of bools) {
                for (const mayEdit of bools) {
                    for (const hasRaidenSprint of bools) {
                        all.push({ source, ownerUser, onRaiden, mayEdit, hasRaidenSprint });
                    }
                }
            }
        }
    }

    it("offers the button exactly to a role holder of a personal repository that is not on a Raiden Project and has no iteration project (291:G5)", () => {
        for (const f of all) {
            const want: boolean = f.source === null && f.ownerUser && !f.onRaiden && f.mayEdit;
            expect(warningKind(f) === "offer", JSON.stringify(f)).toBe(want);
        }
    });

    it("shows the banner on every personal repository that is not on a Raiden Project and has no iteration project, and on an organization one only once it has a Raiden sprint (291:G7, 291:G30)", () => {
        for (const f of all) {
            const want: boolean = f.source === null && !f.onRaiden && (f.ownerUser || f.hasRaidenSprint);
            expect(warningKind(f) !== "none", JSON.stringify(f)).toBe(want);
        }
    });

    it("shows no banner once the repository is on a Raiden Project (291:G9)", () => {
        for (const f of all.filter((x) => x.onRaiden)) {
            expect(warningKind(f), JSON.stringify(f)).toBe("none");
        }
    });
});
