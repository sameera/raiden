// @vitest-environment jsdom
// The Active Sprint page (epic #363, story #384). It lists the current sprint's issues and only reads.
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { createRepoStore, type Repo, type RepoStore } from "./repo.tsx";
import { createSignInController, type SignInController } from "./signin.ts";
import { columnMax, isColumn } from "./issuesheet.tsx";
import { fakeSprintGitHub, type FakeSprintGitHub, type FakeWorld } from "./testing/fakesprint.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const GADGETS: Repo = { owner: "acme", name: "gadgets", url: "https://github.com/acme/gadgets" };
const NOW = { number: 1, start: "2026-11-16", end: "2026-11-29" };
const world = (extra: Partial<FakeWorld> = {}): FakeWorld => ({
    linked: true,
    sprints: [NOW],
    issues: [{ number: 11, iteration: 1 }, { number: 12, iteration: 1, state: "CLOSED" }],
    ...extra,
});

let root: HTMLElement;
let unmount: (() => void) | undefined;
let stored: Record<string, unknown>;
const prefs: PreferenceStore = { get: async (key) => stored[key], set: async (key, value) => void (stored[key] = value) };

beforeEach(() => {
    stored = {};
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 20, 12, 0, 0));
    root = document.createElement("div");
    document.body.appendChild(root);
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
    localStorage.clear();
    vi.useRealTimers();
});

const settle = async (): Promise<void> => {
    for (let i = 0; i < 12; i++) {
        await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
    }
};
const nav = (label: string): Promise<void> => act(() => void [...root.querySelectorAll<HTMLElement>(".rd-nav-item")].find((b) => b.getAttribute("aria-label") === label)!.click());
const click = (label: string): Promise<void> => act(() => void [...root.querySelectorAll("button")].find((b) => b.textContent === label || b.getAttribute("aria-label") === label)!.click());
const page = (): HTMLElement | null => root.querySelector<HTMLElement>(".rd-active");
const rows = (): HTMLElement[] => [...root.querySelectorAll<HTMLElement>(".rd-active .rd-lb-row")];
const listed = (): number[] => rows().map((r) => Number(r.dataset.num));
const title = (): string => root.querySelector(".rd-active h1")!.textContent!;
const text = (): string => page()!.textContent ?? "";

function controller(): { signIn: SignInController; end: () => void } {
    let login: string | null = "ada";
    const signIn = createSignInController({ status: async () => login, signIn: async () => ({ login: "ada" }) });
    return { signIn, end: () => ((login = null), signIn.check()) };
}

async function mount(gateway: FakeSprintGitHub, repo: RepoStore = createRepoStore(WIDGETS), signIn: SignInController = controller().signIn, banner: boolean = false): Promise<void> {
    await act(async () => {
        unmount = await mountApp(root, { prefs, signIn, gateway, repo, ...(banner ? { banner: { icon: "r.png" } } : {}) });
    });
    await settle();
}
async function open(gateway: FakeSprintGitHub, repo?: RepoStore, signIn?: SignInController): Promise<void> {
    await mount(gateway, repo, signIn);
    await nav("Active Sprint");
    await settle();
}

describe("opening Active Sprint", () => {
    it("opens from the first item, above Grooming, without changing the address, as the one current item (363:G46)", async () => {
        const before: string = location.href;
        await open(fakeSprintGitHub(world()));
        const labels = [...root.querySelectorAll(".rd-nav-item")].map((e) => e.getAttribute("aria-label"));
        expect(labels.slice(0, 2)).toEqual(["Active Sprint", "Grooming"]);
        expect(page()).not.toBeNull();
        expect(location.href).toBe(before);
        expect([...root.querySelectorAll(".rd-nav-item[aria-current=\"page\"]")].map((e) => e.getAttribute("aria-label"))).toEqual(["Active Sprint"]);
    });

    it("names the sprint and its dates and lists each open and closed issue once (363:G1, 363:G4)", async () => {
        await open(fakeSprintGitHub(world({ sprints: [NOW, { number: 2, start: "2026-11-19", end: "2026-12-02" }] })));
        expect(title()).toBe("Sprint 1 · Nov 16 – Nov 29");
        expect(listed()).toEqual([11, 12]);
    });

    it("says there is no current sprint and names the next one and its start (363:G5)", async () => {
        await open(fakeSprintGitHub(world({ sprints: [{ number: 3, start: "2026-12-01", end: "2026-12-14" }] })));
        expect(text()).toContain("There is no current sprint. The next sprint, Sprint 3, starts Dec 1.");
        expect(rows()).toEqual([]);
    });

    it("says that none is planned when no sprint starts later (363:G5)", async () => {
        await open(fakeSprintGitHub(world({ sprints: [] })));
        expect(text()).toContain("There is no current sprint. No next sprint is planned.");
    });

    it("says how many issues GitHub did not show (363:G7)", async () => {
        await open(fakeSprintGitHub(world({ issues: [{ number: 11, iteration: 1 }, { number: 12, iteration: 1, hidden: true }, { number: 13, iteration: 1, hidden: true }] })));
        expect(listed()).toEqual([11]);
        expect(text()).toContain("2 issues in this sprint are not shown, because GitHub did not show them to you.");
    });

    it("shows the cause and Try again with no issue when a request fails, and reads again on Try again (363:G6)", async () => {
        let failing: boolean = true;
        const gateway = fakeSprintGitHub(world({ pageSize: 1, fail: (r, operation) => (failing && operation === "ActiveSprintItems" && (r.body as { variables: { cursor: unknown } }).variables.cursor ? { ok: false, kind: "rate-limit" } : undefined) }));
        await open(gateway);
        expect(text()).toContain("GitHub's rate limit was reached.");
        expect(rows()).toEqual([]);
        failing = false;
        await click("Try again");
        await settle();
        expect(listed()).toEqual([11, 12]);
    });

    it("shows every project's page, not the prompt to pick a repository, while All Projects is chosen (459:AC1)", async () => {
        const repo = createRepoStore(WIDGETS);
        await mount(fakeSprintGitHub(world()), repo, undefined, true);
        await act(() => repo.setAllProjects());
        await settle();
        if (root.querySelector(".rd-mobile-nav")) await click("Navigation");
        await nav("Active Sprint");
        await settle();
        expect(root.querySelector(".rd-pick-prompt")).toBeNull();
        expect(root.querySelector("h1")!.textContent).toBe("All Projects");
    });
});

describe("an issue on the page", () => {
    const link = (num: number): HTMLAnchorElement => root.querySelector<HTMLAnchorElement>(`.rd-active .rd-lb-row[data-num="${num}"] a.rd-ref`)!;
    const press = (num: number, init: MouseEventInit): Promise<boolean> =>
        act(async () => void 0).then(() => {
            let left: boolean = false;
            const event = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init });
            act(() => {
                left = link(num).dispatchEvent(event);
            });
            return left;
        });

    it("opens in the issue sheet on a plain click and on GitHub with Ctrl+Click (363:G9)", async () => {
        await open(fakeSprintGitHub(world()));
        expect(link(12).getAttribute("href")).toBe("https://github.com/acme/widgets/issues/12");
        // Ctrl+Click is left to the browser, which follows the link.
        expect(await press(12, { ctrlKey: true })).toBe(true);
        expect(root.querySelector(".rd-issue-sheet")).toBeNull();
        expect(await press(12, {})).toBe(false);
        await settle();
        expect(root.querySelector(".rd-issue-sheet")!.textContent).toContain("Issue 12");
        expect(root.querySelector(".rd-issue-sheet")!.classList.contains("rd-issue-sheet--column")).toBe(false);
    });

    it("offers no control that changes a status, a sprint or an update, on the page or in the sheet (363:G10)", async () => {
        const gateway = fakeSprintGitHub(world());
        await open(gateway);
        expect(page()!.querySelectorAll("button, input, select, textarea, [draggable=\"true\"]").length).toBe(0);
        await press(11, {});
        await settle();
        const buttons = [...root.querySelectorAll(".rd-issue-sheet button:not([role=\"tab\"])")].map((b) => b.getAttribute("aria-label") ?? b.textContent);
        expect(buttons).toEqual(["Close issue"]);
        expect(gateway.requests.filter((r) => r.to === "backend").map((r) => r.path)).toEqual(expect.not.arrayContaining(["/grooming/move"]));
        expect(JSON.stringify(gateway.requests)).not.toContain("mutation");
    });
});

describe("answers are fresh", () => {
    it("drops an answer for an earlier repository (363:G37)", async () => {
        let release: (r: GitHubResult) => void = () => undefined;
        let slow: boolean = false;
        const gateway = fakeSprintGitHub(world({
            fail: (_, operation) => (slow && operation === "ActiveSprintItems" ? new Promise<GitHubResult>((r) => (release = r)) : undefined),
        }));
        const repo = createRepoStore(WIDGETS);
        await mount(gateway, repo);
        slow = true;
        await nav("Active Sprint");
        await settle();
        const late = release;
        slow = false;
        gateway.world.sprints = [{ ...NOW, name: "Gadget sprint" }];
        await act(() => repo.set(GADGETS));
        await settle();
        await act(async () => late({ ok: false, kind: "rate-limit" }));
        await settle();
        expect(title()).toContain("Gadget sprint");
        expect(text()).not.toContain("rate limit");
    });

    it("reads everything again at each opening, so a saved sprint move shows (363:G38)", async () => {
        const gateway = fakeSprintGitHub(world({ linked: false, sprints: [{ ...NOW, origin: "raiden" }], assignments: [[11, 1]] }));
        await open(gateway);
        expect(listed()).toEqual([11]);
        gateway.world.assignments = [[12, 1]];
        await nav("Timeline");
        await settle();
        await nav("Active Sprint");
        expect(rows()).toEqual([]);
        await settle();
        expect(listed()).toEqual([12]);
    });

    it("leaves no issue or title on the screen or in browser storage after sign-out (363:G39)", async () => {
        const auth = controller();
        await open(fakeSprintGitHub(world({ issues: [{ number: 11, iteration: 1, title: "A private title" }] })), undefined, auth.signIn);
        expect(root.textContent).toContain("A private title");
        await act(async () => auth.end());
        await settle();
        expect(root.textContent).not.toContain("A private title");
        expect(JSON.stringify(stored) + JSON.stringify({ ...localStorage })).not.toContain("A private title");
    });
});

describe("Grooming's issue sheet", () => {
    it("keeps its column rule (363:G45)", () => {
        for (let grooming = 0; grooming <= 2400; grooming += 37) {
            for (let side = 0; side <= 720; side += 41) {
                expect(isColumn(grooming, side)).toBe(grooming > 0 && columnMax(grooming, side) >= 520);
            }
        }
    });

    it("keeps its button that adds sub-issues to a sprint after Active Sprint was open (363:G45)", async () => {
        const gateway = fakeSprintGitHub(world({
            linked: false,
            sprints: [{ ...NOW, origin: "raiden" }],
            issues: [{ number: 11 }, { number: 12 }],
            assignments: [[11, 1]],
            fail: (request, operation) => {
                if (operation === "sync") {
                    return { ok: true, status: 200, body: { source: null, mayEdit: true, milestones: [], sprints: [{ id: "R_1", name: "Sprint 1", start: NOW.start, end: NOW.end, origin: "raiden" }], assignments: [{ issue: "I_11", sprint: "R_1" }] } };
                }
                if (request.path.endsWith("/issues/11/sub_issues")) {
                    return { ok: true, status: 200, body: [{ node_id: "I_12", number: 12, title: "Child", state: "open", html_url: "https://github.com/acme/widgets/issues/12" }] };
                }
                return undefined;
            },
        }));
        const openSheet = async (scope: string): Promise<void> => {
            await act(async () => root.querySelector<HTMLAnchorElement>(`${scope} .rd-lb-row[data-num="11"] a.rd-ref`)!.click());
            await settle();
            await click("Close issue");
            await act(async () => root.querySelector<HTMLAnchorElement>(`${scope} .rd-lb-row[data-num="11"] a.rd-ref`)!.click());
            await settle();
        };
        const addAll = (): Element | undefined => [...root.querySelectorAll(".rd-issue-sheet button")].find((b) => b.textContent === "Add all to Sprint 1");
        await open(gateway);
        await openSheet(".rd-active");
        expect(addAll()).toBeUndefined();
        await click("Close issue");
        await nav("Grooming");
        await settle();
        await openSheet(".rd-groom");
        expect(addAll()).toBeDefined();
    });
});
