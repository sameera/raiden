// @vitest-environment jsdom
// Epic #337: single-repository Grooming is unchanged by All Projects (337:G21).
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, type FakeIssue } from "./testing/fakegraph.ts";
import { clearGroomingCache } from "./groomingcache.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const sprint = (id: string, start: string, end: string): Record<string, unknown> => ({ id, field: "F", iteration: id, name: `Sprint ${id}`, start, end, origin: "github" });
const ISSUES: FakeIssue[] = [{ n: 1, title: "In a", sprints: [["P", "F", "a"]] }, { n: 3, title: "Loose" }];

let root: HTMLElement;
let unmount: (() => void) | undefined;
const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
beforeEach(() => {
    root = document.createElement("div");
    document.body.appendChild(root);
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
    vi.restoreAllMocks();
    vi.useRealTimers();
});

describe("single-repository Grooming beside All Projects", () => {
    it("still lets an editor drag a row and edit a sprint goal, with the single-repository bands and backlog (337:G21)", async () => {
        // Sprint "a" is the current one: an ended sprint's goal is not edited.
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(new Date(2026, 9, 7, 12, 0, 0));
        const stored: Record<string, unknown> = showAllBands();
        const prefs: PreferenceStore = { get: async (k: string) => stored[k], set: async (k: string, v: unknown) => void (stored[k] = v) };
        clearGroomingCache();
        await act(async () => {
            unmount = await mountApp(root, {
                initialPage: "grooming",
                prefs,
                signIn: createSignInController({ status: async () => "ada", signIn: async () => ({ login: "ada" }) }),
                gateway: fakeGitHub({
                    issues: ISSUES,
                    sync: { source: { project: "P", field: "F" }, sprints: [sprint("a", "2026-10-05", "2026-10-18")], milestones: [], goals: { a: "Goal" }, mayEdit: true },
                }),
                repo: createRepoStore(WIDGETS),
            });
        });
        for (let i = 0; i < 8; i++) {
            await flush();
        }
        expect(root.querySelector("[data-page=all-projects]")).toBeNull();
        expect(root.querySelector(".rd-lb-row[data-num=\"3\"]")!.getAttribute("draggable")).toBe("true");
        expect(root.querySelector('textarea[aria-label="Sprint goal for Sprint a"]')).toBeTruthy();
        expect(root.querySelector(`.rd-band[data-sprint="a"]`)).toBeTruthy();
    });
});
