// @vitest-environment jsdom
// Epic #291: the shell behaviour that the Raiden Project indicator must leave as it was (G25–G27).
import { act } from "preact/test-utils";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, type FakeGitHub } from "./testing/fakegraph.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };

let root: HTMLElement;
let unmount: (() => void) | undefined;
const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
async function settle(): Promise<void> {
    for (let i = 0; i < 8; i++) {
        await flush();
    }
}
beforeEach(() => {
    root = document.createElement("div");
    document.body.appendChild(root);
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
});

async function open(onRaiden: boolean): Promise<FakeGitHub> {
    const stored: Record<string, unknown> = showAllBands();
    const prefs: PreferenceStore = { get: async (k: string) => stored[k], set: async (k: string, v: unknown) => void (stored[k] = v) };
    const gateway: FakeGitHub = fakeGitHub({ issues: [{ n: 1, title: "One" }], sync: { source: null, sprints: [], milestones: [], mayEdit: true, ownerUser: true, onRaiden } });
    await act(async () => {
        unmount = await mountApp(root, {
            prefs,
            signIn: createSignInController({ status: async () => "ada", signIn: async () => ({ login: "ada" }), signOut: async () => undefined }),
            gateway,
            repo: createRepoStore(WIDGETS),
            banner: { icon: "raiden-128x.png" },
            projectIcon: "raiden-128x.png",
        });
    });
    await settle();
    return gateway;
}

describe("the bar across the top of the web view", () => {
    it("holds only the repository breadcrumb and the avatar, with the indicator showing or not (291:G25)", async () => {
        for (const onRaiden of [false, true]) {
            await open(onRaiden);
            const bar: HTMLElement = root.querySelector<HTMLElement>(".rd-banner")!;
            const controls: string[] = Array.from(bar.querySelectorAll<HTMLElement>("button, a, input, select, [tabindex], [role=button]")).map((e) => e.className.split(" ")[0]!);
            expect(controls, `onRaiden ${onRaiden}`).toEqual(["rd-breadcrumb", "rd-banner__avatar"]);
            expect(root.querySelector(".rd-eyebrow__mark") !== null).toBe(onRaiden);
            expect(bar.querySelector(".rd-eyebrow, .rd-eyebrow__mark, .rd-eyebrow__unknown")).toBeNull();
            unmount?.();
            root.innerHTML = "";
        }
    });
});

describe("the repository menu", () => {
    it("sends no request to GitHub, and none to Raiden, when it is opened and typed in, on a Raiden Project too (291:G26)", async () => {
        const gateway: FakeGitHub = await open(true);
        const before: number = gateway.requests.length + gateway.backend.length + gateway.choiceReads.length;
        await act(async () => void root.querySelector<HTMLButtonElement>(".rd-breadcrumb")!.click());
        await settle();
        const search: HTMLInputElement = root.querySelector<HTMLInputElement>(".rd-menu input")!;
        expect(search).not.toBeNull();
        for (const text of ["w", "wi", "wid", ""]) {
            await act(async () => {
                search.value = text;
                search.dispatchEvent(new Event("input", { bubbles: true }));
            });
        }
        expect(gateway.requests.length + gateway.backend.length + gateway.choiceReads.length).toBe(before);
    });
});

describe("what the Raiden pages import and how they send", () => {
    const dir: string = __dirname;
    const sources: string[] = readdirSync(dir).filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\./.test(f));

    it("imports nothing from the extension or the web view (291:G27)", () => {
        for (const f of sources) {
            const imports: string[] = Array.from(readFileSync(resolve(dir, f), "utf8").matchAll(/from\s+"([^"]+)"/g)).map((m) => m[1]!);
            for (const spec of imports) {
                expect(spec, f).not.toMatch(/apps\/|@raiden\/(extension|web)|chrome-extension|\.\.\/\.\.\/\.\.\/apps/);
            }
        }
    });

    it("sends requests only through the connection the host supplies (291:G27)", () => {
        for (const f of sources) {
            expect(readFileSync(resolve(dir, f), "utf8"), f).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|new\s+WebSocket|sendBeacon|new\s+EventSource|chrome\.runtime/);
        }
    });

    it("the choice read and the switch go through the gateway, to the backend (291:G27)", async () => {
        const gateway: FakeGitHub = await open(false);
        const paths: string[] = [...gateway.backend, ...gateway.choiceReads].map((r) => r.path);
        expect(paths).toContain("/grooming/choice");
        expect([...gateway.backend, ...gateway.choiceReads].every((r) => r.to === "backend")).toBe(true);
    });
});
