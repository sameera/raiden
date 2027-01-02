// @vitest-environment jsdom
// Epic #143, story #144: a dropped parent takes its children along (D1–D9, D12).
import { render } from "preact";
import { act } from "preact/test-utils";
import type { LiveIssue } from "./backlogload.ts";
import { BandRows } from "./bandrows.tsx";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo, type RepoStore } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, idOf, type FakeGitHub, type FakeIssue, type FakeOptions } from "./testing/fakegraph.ts";
import { MOVE_PATH } from "./moves.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const GADGETS: Repo = { owner: "acme", name: "gadgets", url: "https://github.com/acme/gadgets" };
const sprint = (id: string, start: string, end: string) => ({ id, field: "F", iteration: id, name: `Sprint ${id}`, start, end, origin: "github" });
// On screen: a, then b and c, then the side sheet.
const SPRINTS = [sprint("a", "2026-10-05", "2026-10-18"), sprint("b", "2026-10-19", "2026-11-01"), sprint("c", "2027-01-04", "2027-01-17")];
const MILESTONES = [{ id: "M_1", number: 1, title: "One", due: "2026-10-18T00:00:00Z", description: "", state: "OPEN", origin: "github" }];
// Initiative 1 in a: epic 2 in a, with story 3 in b and story 4 with no sprint; a closed epic 7
// the query does not return, with story 6 under it. 5 and 8 stand alone.
const ISSUES: FakeIssue[] = [
    { n: 1, title: "Initiative", sprints: [["P", "F", "a"]] },
    { n: 2, title: "Epic", parent: 1, sprints: [["P", "F", "a"]] },
    { n: 3, title: "Story three", parent: 2, sprints: [["P", "F", "b"]] },
    { n: 4, title: "Story four", parent: 2 },
    { n: 5, title: "Loose leaf", sprints: [["P", "F", "b"]] },
    { n: 6, title: "Story six", parent: 7, sprints: [["P", "F", "a"]] },
    { n: 7, title: "Closed epic", parent: 1, state: "CLOSED", inQuery: false },
    { n: 8, title: "Other in c", sprints: [["P", "F", "c"]] },
];
const id = (n: number): string => idOf("acme/widgets", n);
// Epic #149, D3: GitHub's iteration decides the band, so a fixture places an issue there, not in Raiden.
const placed = (n: number, to: string | null, base: FakeIssue[] = ISSUES): FakeIssue[] =>
    base.map((i) => (i.n === n ? { ...i, sprints: to === null ? [] : ([["P", "F", to]] as [string, string, string][]) } : i));
// Epic #373, D1: a move to another band takes only the children in step with their parent. Here
// story 3 is in its epic's sprint, so the whole subtree follows.
const IN_STEP: FakeIssue[] = placed(3, "a");
const RAIDEN = { id: "raiden:r", field: "", iteration: "", name: "Old", start: "2026-09-01", end: "2026-09-14", origin: "raiden" };

let root: HTMLElement;
let unmount: (() => void) | undefined;
let prefs: PreferenceStore;
let repos: RepoStore;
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

async function open(gateway: FakeGitHub): Promise<void> {
    unmount?.();
    root.innerHTML = "";
    repos = createRepoStore(WIDGETS);
    await act(async () => {
        unmount = await mountApp(root, {
            initialPage: "grooming",
            prefs,
            signIn: createSignInController({ status: async () => "ada", signIn: async () => ({ login: "ada" }) }),
            gateway,
            repo: repos,
        });
    });
    await settle();
}

function live(o: Partial<FakeOptions> & { mayEdit?: boolean; assignments?: Record<string, string | null>; list?: FakeIssue[] } = {}): FakeGitHub {
    const { mayEdit, assignments, list, ...rest } = o;
    return fakeGitHub({
        issues: list ?? ISSUES,
        sync: { source: { project: "P", field: "F" }, sprints: SPRINTS, milestones: MILESTONES, assignments, mayEdit: mayEdit ?? true },
        ...rest,
    });
}

const $ = <T extends Element>(sel: string): T | null => root.querySelector<T>(sel);
const $$ = <T extends Element>(sel: string): T[] => Array.from(root.querySelectorAll<T>(sel));
const band = (key: string): HTMLElement => (key === "none" ? $<HTMLElement>(".rd-sheet")! : $<HTMLElement>(`.rd-band[data-sprint="${key}"]`)!);
const rowsIn = (key: string): string[] => Array.from(band(key).querySelectorAll<HTMLElement>(".rd-lb-row"), (r) => r.dataset.num!);
const row = (n: number): HTMLElement => $<HTMLElement>(`.rd-lb-row[data-num="${n}"]`)!;
const link = (n: number): HTMLElement => $<HTMLElement>(`.rd-lb-row[data-num="${n}"] .rd-ref`)!;
const moves = (g: FakeGitHub): GitHubRequest[] => g.backend.filter((r) => r.path === MOVE_PATH);
const saved = (g: FakeGitHub): string[] => moves(g).map((r) => (r.body as { issue: string }).issue);
const notice = (): HTMLElement | null => $<HTMLElement>(".rd-bands__notice");

class Transfer {
    data: Map<string, string> = new Map();
    set: string[] = [];
    effectAllowed: string = "";
    dropEffect: string = "";
    get types(): string[] {
        return [...this.data.keys()];
    }
    setData(type: string, value: string): void {
        this.set.push(type);
        this.data.set(type, value);
    }
    getData(type: string): string {
        return this.data.get(type) ?? "";
    }
}
function fire(el: Element, type: string, dt: Transfer): void {
    const event: Event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, "dataTransfer", { value: dt });
    el.dispatchEvent(event);
}
async function dragOnto(from: Element, onto: Element): Promise<Transfer> {
    const dt = new Transfer();
    await act(async () => {
        fire(from, "dragstart", dt);
        fire(onto, "dragenter", dt);
        fire(onto, "dragover", dt);
        fire(onto, "drop", dt);
        fire(from, "dragend", dt);
    });
    await settle();
    return dt;
}
async function press(n: number, k: "ArrowUp" | "ArrowDown"): Promise<void> {
    const el: HTMLElement = link(n);
    await act(async () => {
        el.focus();
        el.dispatchEvent(new KeyboardEvent("keydown", { key: k, altKey: true, shiftKey: true, bubbles: true, cancelable: true }));
    });
    await settle();
}

// Move writes the test answers by hand, by issue or in order.
function deferred(): {
    move: FakeOptions["move"];
    answer(r: GitHubResult | undefined, issue?: string): Promise<void>;
    pending(): number;
    most(): number;
} {
    const waiting: { issue: string; resolve: (r: GitHubResult | undefined) => void }[] = [];
    let most: number = 0;
    return {
        move: (request: GitHubRequest) =>
            new Promise<GitHubResult | undefined>((resolve) => {
                waiting.push({ issue: (request.body as { issue: string }).issue, resolve });
                most = Math.max(most, waiting.length);
            }),
        async answer(r, issue) {
            const at: number = issue === undefined ? 0 : waiting.findIndex((w) => w.issue === issue);
            waiting.splice(at, 1)[0]!.resolve(r);
            await settle();
        },
        pending: () => waiting.length,
        most: () => most,
    };
}

describe("a dropped parent takes its children along (story #144)", () => {
    it("moves the initiative and every returned issue below it, at every depth, from its sprint and from none, to the top of the target band (AC1, AC2, AC3, 143:G1, 143:G12, 143:G13)", async () => {
        const gateway = live({ list: IN_STEP });
        await open(gateway);
        await dragOnto(row(1), band("c"));
        expect(rowsIn("c")).toEqual(["1", "2", "3", "4", "6", "8"]);
        expect(rowsIn("a")).toEqual([]);
        expect(rowsIn("b")).toEqual(["5"]);
        // Each moved child is indented under its parent.
        const depth = (n: number): number => Number(row(n).closest<HTMLElement>("[data-depth]")?.dataset.depth ?? row(n).style.getPropertyValue("--rd-depth") ?? 0);
        expect(depth(2)).toBeGreaterThan(depth(1));
        expect(depth(3)).toBeGreaterThan(depth(2));
    });

    it("moves the children the filter hides, too (143:G1)", async () => {
        const gateway = live({ list: IN_STEP });
        await open(gateway);
        const input: HTMLInputElement = $<HTMLInputElement>('input[aria-label="Filter backlog"]')!;
        await act(async () => {
            input.value = "Initiative";
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        await settle();
        await dragOnto(row(1), band("c"));
        expect(new Set(saved(gateway))).toEqual(new Set([1, 2, 3, 4, 6].map(id)));
    });

    it("takes the subtree to the Issues with no sprint band and saves only the issues whose band changed (143:G1, 143:G6)", async () => {
        const gateway = live({ list: IN_STEP });
        await open(gateway);
        await dragOnto(row(2), band("none"));
        expect(rowsIn("none").slice(0, 3)).toEqual(["2", "3", "4"]);
        expect(saved(gateway)).toEqual([id(2), id(3)]);
        expect(moves(gateway).every((r) => (r.body as { sprint: string | null }).sprint === null)).toBe(true);
    });

    it("keeps the parent, the siblings and the other ancestors where they were (143:G3)", async () => {
        const gateway = live({ list: IN_STEP });
        await open(gateway);
        await dragOnto(row(2), band("c"));
        expect(rowsIn("a")).toEqual(["1", "6"]);
        expect(rowsIn("c")).toEqual(["2", "3", "4", "8"]);
        expect(saved(gateway)).not.toContain(id(1));
        expect(saved(gateway)).not.toContain(id(6));
    });

    it("never saves the closed parent the query did not return (143:G4)", async () => {
        const gateway = live();
        await open(gateway);
        await dragOnto(row(1), band("c"));
        expect(saved(gateway)).not.toContain(id(7));
        expect(rowsIn("c")).not.toContain("7");
    });

    it("saves each issue once when GitHub reports a loop of parents (143:G5)", async () => {
        const list: FakeIssue[] = [
            { n: 10, title: "Loop a", parent: 11, sprints: [["P", "F", "a"]] },
            { n: 11, title: "Loop b", parent: 10, sprints: [["P", "F", "a"]] },
        ];
        const gateway = live({ list });
        await open(gateway);
        await dragOnto(row(10), band("c"));
        expect(saved(gateway).sort()).toEqual([id(10), id(11)].sort());
        expect(rowsIn("c").sort()).toEqual(["10", "11"]);
    });

    it("dropping a parent on its own band pulls in its children and saves only them (D7, 143:G6, 373:G17)", async () => {
        const gateway = live();
        await open(gateway);
        await dragOnto(row(1), band("a"));
        expect(saved(gateway).sort()).toEqual([3, 4].map(id).sort());
        expect(rowsIn("a")).toEqual(["1", "2", "3", "4", "6"]);
    });

    it("shows the parent and every moved issue in the target band after a reload (AC4, 143:G7)", async () => {
        const gateway = live({ list: IN_STEP });
        await open(gateway);
        await dragOnto(row(1), band("c"));
        await open(gateway);
        expect(rowsIn("c").sort()).toEqual(["1", "2", "3", "4", "6", "8"].sort());
    });

    it("runs at most four saves at once and sends the dropped issue first (143:G8, 373:G18)", async () => {
        const list: FakeIssue[] = [{ n: 1, title: "Big", sprints: [["P", "F", "a"]] }, ...Array.from({ length: 9 }, (_, i) => ({ n: 20 + i, title: `Kid ${i}`, parent: 1 }))];
        const d = deferred();
        const gateway = live({ list, move: d.move });
        await open(gateway);
        await dragOnto(row(1), band("c"));
        expect(d.pending()).toBe(4);
        expect(saved(gateway)[0]).toBe(id(1));
        while (d.pending() > 0) {
            await d.answer(undefined);
            expect(d.pending()).toBeLessThanOrEqual(4);
        }
        expect(d.most()).toBe(4);
        expect(saved(gateway)).toHaveLength(10);
        expect(rowsIn("c")).toHaveLength(10);
    });

    it("sends every waiting save to the drop's repository and target after the lead switches repository (143:G9, 143:G26, 373:G18)", async () => {
        const list: FakeIssue[] = [{ n: 1, title: "Big", sprints: [["P", "F", "a"]] }, ...Array.from({ length: 7 }, (_, i) => ({ n: 20 + i, title: `Kid ${i}`, parent: 1 }))];
        const d = deferred();
        const gateway = live({ list, move: d.move });
        await open(gateway);
        await dragOnto(row(1), band("c"));
        await act(async () => repos.set(GADGETS));
        await settle();
        while (d.pending() > 0) {
            await d.answer({ ok: false, kind: "other" });
        }
        expect(moves(gateway)).toHaveLength(8);
        for (const r of moves(gateway)) {
            expect(r.body).toMatchObject({ owner: "acme", name: "widgets", sprint: "c" });
        }
        // The results of the old page are not shown on the new one.
        expect(root.textContent).not.toMatch(/not saved/);
    });

    it("shows how many moves are still saving, and clears when they have all returned (143:G22, 143:G30)", async () => {
        const d = deferred();
        const gateway = live({ list: IN_STEP, move: d.move });
        await open(gateway);
        await dragOnto(row(1), band("c"));
        expect(notice()?.textContent).toBe("Saving 5 moves…");
        expect(notice()?.getAttribute("role")).toBe("status");
        await d.answer(undefined);
        expect(notice()?.textContent).toBe("Saving 4 moves…");
        while (d.pending() > 0) {
            await d.answer(undefined);
        }
        expect(notice()).toBeNull();
    });

    it("rolls back only the child whose save failed and names it (AC5, 143:G10, 143:G11, 143:G30, 373:G19)", async () => {
        const gateway = live({ list: IN_STEP, move: (r) => ((r.body as { issue: string }).issue === id(3) ? { ok: false, kind: "network" } : undefined) });
        await open(gateway);
        await dragOnto(row(1), band("c"));
        expect(rowsIn("a")).toEqual(["3"]);
        expect(rowsIn("b")).toEqual(["5"]);
        expect(rowsIn("c")).toEqual(["1", "2", "4", "6", "8"]);
        expect(notice()?.textContent).toBe("The move of #3 was not saved. Raiden's backend is unavailable.");
        expect(notice()?.getAttribute("role")).toBe("alert");
    });

    it("names every unsaved issue of the drop with its cause, not only the last (143:G11)", async () => {
        const gateway = live({
            list: IN_STEP,
            move: (r) => {
                const issue: string = (r.body as { issue: string }).issue;
                return issue === id(3) || issue === id(4) ? { ok: false, kind: "permission" } : issue === id(6) ? { ok: false, kind: "other", reason: "unknown-sprint" } : undefined;
            },
        });
        await open(gateway);
        await dragOnto(row(1), band("c"));
        expect(notice()?.textContent).toBe(
            "The moves of #3 and #4 were not saved. You are not allowed to move this repository's issues. The move of #6 was not saved. That sprint no longer exists.",
        );
        expect(rowsIn("c")).toEqual(["1", "2", "8"]);
    });

    it("lands the moved rows directly under an ancestor already in the target band (D6, 143:G13)", async () => {
        const gateway = live({ list: placed(1, "c", IN_STEP) });
        await open(gateway);
        await dragOnto(row(5), band("c"));
        expect(rowsIn("c")[0]).toBe("5");
        await dragOnto(row(2), band("c"));
        const rows: string[] = rowsIn("c");
        expect(rows.slice(rows.indexOf("1"), rows.indexOf("1") + 4)).toEqual(["1", "2", "3", "4"]);
        expect(rows[0]).toBe("5");
    });

    it("moves a parent and all its children with Alt+Shift+Down and Alt+Shift+Up, and focus follows (AC6, 143:G21, 143:G29)", async () => {
        const gateway = live({ list: IN_STEP });
        await open(gateway);
        await press(2, "ArrowDown");
        expect(rowsIn("b")).toEqual(["2", "3", "4", "5"]);
        expect(saved(gateway)).toEqual([id(2), id(3), id(4)]);
        expect(document.activeElement).toBe(link(2));
        // Alt+Shift+Up lands the block as the last rows under its anchor, after 6 (D6).
        await press(2, "ArrowUp");
        expect(rowsIn("a")).toEqual(["1", "6", "2", "3", "4"]);
        expect(document.activeElement).toBe(link(2));
    });

    it("sends only the repository, the issue's identity and the target, and writes nothing to GitHub (143:G18, 143:G20)", async () => {
        const gateway = live({ list: IN_STEP });
        await open(gateway);
        const before: number = gateway.requests.length;
        await dragOnto(row(1), band("c"));
        expect(gateway.requests.length).toBe(before);
        for (const r of moves(gateway)) {
            expect(Object.keys(r.body as object).sort()).toEqual(["issue", "name", "owner", "sprint"]);
        }
        expect(Object.keys(gateway.assignments).sort()).toEqual([1, 2, 3, 4, 6].map(id).sort());
    });
});

describe("existing behaviour kept by a parent drop (story #144)", () => {
    it("gives a reader no draggable rows and no Alt+Shift moves, and a band refuses a drag from outside Raiden (143:G23)", async () => {
        const gateway = live({ mayEdit: false });
        await open(gateway);
        expect($$<HTMLElement>(".rd-lb-row").some((r) => r.getAttribute("draggable") === "true")).toBe(false);
        await dragOnto(row(1), band("c"));
        await press(1, "ArrowDown");
        const outside = new Transfer();
        outside.data.set("text/plain", "#1");
        await act(async () => fire(band("c"), "drop", outside));
        await settle();
        expect(moves(gateway)).toEqual([]);
        expect(rowsIn("a")).toEqual(["1", "2", "6"]);
    });

    it("drags the row and carries no link when a parent drag starts on its link (143:G24)", async () => {
        const gateway = live();
        await open(gateway);
        const dt = await dragOnto(row(2).querySelector("a.rd-ref")!, band("c"));
        expect(dt.set).toEqual(["application/x-raiden-row"]);
        expect(rowsIn("c")).toContain("2");
    });

    it("keeps one save in flight per issue, and a newer target replaces the waiting one (143:G25)", async () => {
        const d = deferred();
        const gateway = live({ move: d.move });
        await open(gateway);
        await dragOnto(row(5), band("c"));
        await dragOnto(row(5), band("a"));
        await dragOnto(row(5), band("none"));
        expect(d.pending()).toBe(1);
        await d.answer(undefined);
        await d.answer(undefined);
        expect(moves(gateway).map((r) => (r.body as { sprint: string | null }).sprint)).toEqual(["c", null]);
    });

    it("flags every moved row whose band differs from its GitHub sprint (143:G28)", async () => {
        // Epic #149, D4, D6: a drop into a Raiden sprint clears each moved row's iteration in GitHub,
        // so every moved row differs from GitHub, which now holds no sprint for it.
        const gateway = live({ list: IN_STEP, sync: { source: { project: "P", field: "F" }, sprints: [...SPRINTS, RAIDEN], milestones: MILESTONES, mayEdit: true } });
        await open(gateway);
        await dragOnto(row(2), band("raiden:r"));
        expect(row(2).querySelector(".rd-lb-flag")?.textContent).toBe("In GitHub: no sprint");
        expect(row(3).querySelector(".rd-lb-flag")?.textContent).toBe("In GitHub: no sprint");
        expect(row(4).querySelector(".rd-lb-flag")?.textContent).toBe("In GitHub: no sprint");
        expect(row(5).querySelector(".rd-lb-flag")).toBeNull();
    });

    it("keeps focus on a row moved by keyboard after its save fails and it goes back (143:G29)", async () => {
        const gateway = live({ move: () => ({ ok: false, kind: "network" }) });
        await open(gateway);
        await press(5, "ArrowDown");
        expect(rowsIn("b")).toContain("5");
        expect(document.activeElement).toBe(link(5));
    });

    it("changes nothing for a leaf dropped on its own band (143:G31)", async () => {
        const gateway = live();
        await open(gateway);
        await dragOnto(row(5), band("b"));
        expect(moves(gateway)).toEqual([]);
        expect(rowsIn("b")).toEqual(["3", "5"]);
        expect(notice()).toBeNull();
    });
});

describe("a dropped leaf moves alone (story #145)", () => {
    it("moves only the dropped leaf and saves only it (AC1, 143:G2)", async () => {
        const gateway = live();
        await open(gateway);
        await dragOnto(row(3), band("c"));
        expect(rowsIn("c")).toEqual(["3", "8"]);
        expect(saved(gateway)).toEqual([id(3)]);
        expect(gateway.assignments).toEqual({ [id(3)]: "c" });
    });

    it("keeps the leaf's parent and siblings in their bands (AC2, 143:G3)", async () => {
        const gateway = live();
        await open(gateway);
        await dragOnto(row(4), band("b"));
        expect(rowsIn("a")).toEqual(["1", "2", "6"]);
        expect(rowsIn("b")).toContain("4");
        expect(rowsIn("none")).not.toContain("4");
        expect(saved(gateway)).toEqual([id(4)]);
    });

    it("shows the leaf under its parent path in the target band (AC3)", async () => {
        const gateway = live();
        await open(gateway);
        await dragOnto(row(4), band("c"));
        const crumbs: string[] = Array.from(band("c").querySelectorAll<HTMLElement>(".rd-lb-crumb"), (c) => c.dataset.num!);
        expect(crumbs).toEqual(["1", "2"]);
        const head: Element = band("c").querySelector(".rd-lb-crumb")!.closest(".rd-lb-group")!;
        expect(head.querySelector('.rd-lb-row[data-num="4"]')).not.toBeNull();
    });

    it("lands the leaf directly under its parent when the parent shows in the target band (AC3, D6, 143:G12, 143:G13)", async () => {
        const gateway = live({ list: placed(2, "c") });
        await open(gateway);
        await dragOnto(row(5), band("c"));
        expect(rowsIn("c")).toEqual(["5", "2", "8"]);
        await dragOnto(row(3), band("c"));
        expect(rowsIn("c")).toEqual(["5", "2", "3", "8"]);
        expect(Number(row(3).dataset.depth)).toBeGreaterThan(Number(row(2).dataset.depth));
    });

    it("moves a leaf alone with Alt+Shift, under its parent there (143:G2, 143:G21)", async () => {
        const gateway = live({ assignments: { [id(2)]: "b" } });
        await open(gateway);
        await press(6, "ArrowDown");
        expect(saved(gateway)).toEqual([id(6)]);
        expect(rowsIn("b")).toContain("6");
        await press(4, "ArrowUp");
        expect(saved(gateway)).toEqual([id(6), id(4)]);
        const rows: string[] = rowsIn("c");
        expect(rows).toContain("4");
    });
});

describe("a detached parent path is muted (story #146)", () => {
    const crumb = (key: string, n: number): HTMLElement => band(key).querySelector<HTMLElement>(`.rd-lb-crumb[data-num="${n}"]`)!;
    const css: string = readFileSync(resolve(__dirname, "app.css"), "utf8");

    it("draws a parent path entry that names an issue in another band in the muted text color (AC1, 143:G14)", async () => {
        await open(live());
        // Story 3 sits in b; its parent 2 and grandparent 1 sit in a.
        expect(crumb("b", 1).classList.contains("is-detached")).toBe(true);
        expect(crumb("b", 2).classList.contains("is-detached")).toBe(true);
        expect(css).toMatch(/\.rd-lb-crumb\.is-detached[^{]*\{[^}]*color:\s*var\(--rd-fg-muted\)/);
    });

    it("shows a parent in the same band as a row in the normal text color, with the path naming only other bands (AC2, 143:G15)", async () => {
        await open(live());
        // Epic 2 and initiative 1 share band a: 2 is a row under 1, not a crumb.
        expect(rowsIn("a")).toEqual(["1", "2", "6"]);
        expect(band("a").querySelector('.rd-lb-crumb[data-num="1"]')).toBeNull();
        expect(band("a").querySelector('.rd-lb-crumb[data-num="2"]')).toBeNull();
        expect(row(2).classList.contains("is-detached")).toBe(false);
        expect(row(2).querySelector(".is-detached")).toBeNull();
    });

    it("names the band the parent sits in for screen readers and as a hover tip (AC4, 143:G16)", async () => {
        await open(live());
        expect(crumb("b", 2).textContent).toContain("In Sprint a");
        expect(crumb("b", 2).getAttribute("title")).toBe("In Sprint a");
        // Story 3 dropped on c: its parent shows in c's path naming band a.
        await dragOnto(row(3), band("c"));
        expect(crumb("c", 2).getAttribute("title")).toBe("In Sprint a");
        // A parent in the side sheet is named as that band.
        await open(live({ list: placed(2, null) }));
        expect(crumb("b", 2).getAttribute("title")).toBe("In Issues with no sprint");
        expect(crumb("b", 2).querySelector(".rd-lb-outside")?.textContent).toBe(" (In Issues with no sprint)");
    });

    it("gives a detached entry no Not in the backlog query label and no lighter weight (143:G17)", async () => {
        await open(live());
        const c: HTMLElement = crumb("b", 2);
        expect(c.classList.contains("is-outside")).toBe(false);
        expect(c.textContent).not.toMatch(/Not in the backlog query/);
        expect(css).not.toMatch(/\.rd-lb-crumb\.is-detached[^{]*\{[^}]*font-weight/);
    });

    it("keeps a parent the query did not return muted, lighter, labelled, and Parent not visible as it is (AC3, 143:G27)", async () => {
        const list: FakeIssue[] = [...ISSUES, { n: 30, title: "Hidden-parent story", hiddenParent: true, parent: 31, sprints: [["P", "F", "b"]] }];
        await open(live({ list }));
        // Story 6 sits under the closed epic 7, which the query did not return.
        const outside: HTMLElement = crumb("a", 7);
        expect(outside.classList.contains("is-outside")).toBe(true);
        expect(outside.classList.contains("is-detached")).toBe(false);
        expect(outside.getAttribute("title")).toBe("Not in the backlog query, closed");
        expect(outside.querySelector(".rd-lb-outside")?.textContent).toBe(" (Not in the backlog query, closed)");
        expect(css).toMatch(/\.rd-lb-crumb\.is-outside[^{]*\{[^}]*var\(--rd-fg-muted\)[^}]*font-weight:\s*400/);
        // A parent GitHub will not show keeps "Parent not visible" and its label.
        const host: HTMLElement = document.createElement("div");
        document.body.appendChild(host);
        const orphan: LiveIssue = { id: "X", number: 9, title: "Orphan", state: "OPEN", repo: "acme/widgets", parentId: "ghost", inQuery: true };
        await act(async () =>
            render(
                <BandRows issues={[orphan]} band="a" assigned={new Map([["X", "a"]])} filter="" order={null} onOrder={() => {}} current={WIDGETS} bandName={() => "Sprint a"} />,
                host,
            ),
        );
        const hidden: HTMLElement = host.querySelector<HTMLElement>(".rd-lb-crumb.is-hidden")!;
        expect(hidden.textContent).toBe("Parent not visible (Not in the backlog query)");
        expect(hidden.classList.contains("is-outside")).toBe(true);
        expect(hidden.classList.contains("is-detached")).toBe(false);
        expect(hidden.getAttribute("title")).toBe("Not in the backlog query");
        render(null, host);
        host.remove();
    });
});

describe("a side-sheet drop follows the same placement (143:G13)", () => {
    it("lands a sheet drop at the top of the band whatever the marker points at (143:G13)", async () => {
        const gateway = live();
        await open(gateway);
        await dragOnto(row(4), band("c"));
        expect(rowsIn("c")[0]).toBe("4");
    });
});
