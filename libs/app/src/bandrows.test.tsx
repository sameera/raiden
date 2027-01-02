// @vitest-environment jsdom
// Story #89: each issue appears once, in its own sprint's band (D6, D7).
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, type FakeGitHub, type FakeIssue } from "./testing/fakegraph.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const SOURCE = { project: "P", field: "F" };
const sprint = (id: string, start: string, end: string) => ({ id: `F#${id}`, field: "F", iteration: id, name: `Sprint ${id}`, start, end, origin: "github" });
const SPRINTS = [sprint("a", "2026-11-02", "2026-11-15"), sprint("b", "2026-11-16", "2026-11-29")];
const inA: [string, string, string] = ["P", "F", "a"];
const inB: [string, string, string] = ["P", "F", "b"];

let root: HTMLElement;
let unmount: (() => void) | undefined;
let stored: Record<string, unknown>;
let prefs: PreferenceStore;
const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));

beforeEach(() => {
    root = document.createElement("div");
    document.body.appendChild(root);
    stored = showAllBands();
    prefs = { get: async (k: string) => stored[k], set: async (k: string, v: unknown) => void (stored[k] = v) };
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
});

async function open(issues: FakeIssue[]): Promise<FakeGitHub> {
    const gateway = fakeGitHub({ issues, sync: { source: SOURCE, sprints: SPRINTS } });
    await act(async () => {
        unmount = await mountApp(root, {
            initialPage: "grooming",
            prefs,
            signIn: createSignInController({ status: async () => "ada", signIn: async () => ({ login: "ada" }) }),
            gateway,
            repo: createRepoStore(WIDGETS),
        });
    });
    for (let i = 0; i < 8; i++) {
        await flush();
    }
    return gateway;
}

// A band's rows as "<crumb numbers>: <row number>@<depth> ...", one entry per group.
function band(id: string): string[] {
    const el = root.querySelector<HTMLElement>(`.rd-band[data-sprint="${id}"]`)!;
    return Array.from(el.querySelectorAll<HTMLElement>(".rd-lb-group"), (g) => {
        const head = Array.from(g.querySelectorAll<HTMLElement>(".rd-lb-crumb"), (c) => c.dataset.num).join(">");
        const rows = Array.from(g.querySelectorAll<HTMLElement>(".rd-lb-row"), (r) => `${r.dataset.num}@${r.dataset.depth}`).join(" ");
        return head ? `${head}: ${rows}` : rows;
    });
}
const rowNums = (): string[] => Array.from(root.querySelectorAll<HTMLElement>(".rd-lb-row"), (r) => r.dataset.num!);

describe("issues in their sprint's band (story #89)", () => {
    it("starts expanded through initiatives and collapses each epic's stories", async () => {
        await open([
            { n: 1, issueType: "Initiative", sprints: [inA] },
            { n: 2, parent: 1, issueType: "Epic", sprints: [inA] },
            { n: 3, parent: 2, issueType: "Story", sprints: [inA] },
            { n: 4, parent: 3, issueType: "Task", sprints: [inA] },
            { n: 5, labels: ["type:epic"] },
            { n: 6, parent: 5, issueType: "Story" },
        ]);
        const a = root.querySelector<HTMLElement>('.rd-band[data-sprint="F#a"]')!;
        const sheet = root.querySelector<HTMLElement>('.rd-sheet')!;
        const numbers = (host: HTMLElement): string[] => Array.from(host.querySelectorAll<HTMLElement>(".rd-lb-row"), (row) => row.dataset.num!);
        expect(numbers(a)).toEqual(["1", "2"]);
        expect(numbers(sheet)).toEqual(["5"]);
        expect(a.querySelector('[aria-label="Expand children of #2"]')?.getAttribute("aria-expanded")).toBe("false");
        act(() => a.querySelector<HTMLButtonElement>('[aria-label="Expand children of #2"]')!.click());
        expect(numbers(a)).toEqual(["1", "2", "3", "4"]);
        expect(numbers(sheet)).toEqual(["5"]);
        act(() => sheet.querySelector<HTMLButtonElement>('[aria-label="Expand children of #5"]')!.click());
        expect(numbers(sheet)).toEqual(["5", "6"]);
    });

    it("collapses nested rows in Backlog and Unplanned, and lets a provenance header collapse its group", async () => {
        await open([
            { n: 1, sprints: [inA] },
            { n: 2, parent: 1, sprints: [inA] },
            { n: 3, parent: 2, sprints: [inA] },
            { n: 4, parent: 1, sprints: [inA] },
            { n: 10 },
            { n: 11, parent: 10 },
            { n: 20, state: "CLOSED" },
            { n: 21, parent: 20 },
        ]);
        const a = root.querySelector<HTMLElement>('.rd-band[data-sprint="F#a"]')!;
        const sheet = root.querySelector<HTMLElement>('.rd-sheet')!;
        const click = (host: HTMLElement, number: number): void => {
            const button = host.querySelector<HTMLButtonElement>(`.rd-lb-toggle[aria-label$="children of #${number}"]`)!;
            act(() => button.click());
        };
        const numbers = (host: HTMLElement): string[] => Array.from(host.querySelectorAll<HTMLElement>('.rd-lb-row'), (row) => row.dataset.num!);
        expect(numbers(a)).toEqual(["1", "2", "3", "4"]);
        click(a, 2);
        expect(numbers(a)).toEqual(["1", "2", "4"]);
        expect(a.querySelector('[aria-label="Expand children of #2"]')?.getAttribute("aria-expanded")).toBe("false");
        click(a, 1);
        expect(numbers(a)).toEqual(["1"]);
        click(a, 1);
        expect(numbers(a)).toEqual(["1", "2", "4"]);
        click(a, 2);
        expect(numbers(a)).toEqual(["1", "2", "3", "4"]);
        expect(numbers(sheet)).toEqual(["10", "11", "21"]);
        click(sheet, 10);
        expect(numbers(sheet)).toEqual(["10", "21"]);
        expect(sheet.querySelector('.rd-lb-crumb[data-num="20"]')).not.toBeNull();
        const headerToggle = sheet.querySelector<HTMLButtonElement>('[aria-label="Collapse group under #20"]')!;
        expect(headerToggle.getAttribute("aria-expanded")).toBe("true");
        act(() => headerToggle.click());
        expect(numbers(sheet)).toEqual(["10"]);
        expect(sheet.querySelector('.rd-lb-crumb[data-num="20"]')).not.toBeNull();
        const expand = sheet.querySelector<HTMLButtonElement>('[aria-label="Expand group under #20"]')!;
        expect(expand.getAttribute("aria-expanded")).toBe("false");
        act(() => expand.click());
        expect(numbers(sheet)).toEqual(["10", "21"]);
    });

    it("shows an issue as a row in its sprint's band and in no other band (AC1, G22)", async () => {
        await open([{ n: 1, sprints: [inA] }, { n: 2, sprints: [inB] }, { n: 3, sprints: [["Other", "G", "a"], inB] }]);
        expect(band("F#a")).toEqual(["1@0"]);
        expect(band("F#b")).toEqual(["2@0", "3@0"]);
        expect(rowNums().filter((n) => n === "1")).toHaveLength(1);
    });

    it("shows a parent in another band, or outside the query, as a crumb only (AC2, G25)", async () => {
        await open([
            { n: 10, title: "Epic", sprints: [inA] },
            { n: 11, parent: 10, sprints: [inB] },
            { n: 20, title: "Closed parent", state: "CLOSED" },
            { n: 21, parent: 20, sprints: [inB] },
        ]);
        expect(band("F#a")).toEqual(["10@0"]);
        expect(band("F#b")).toEqual(["10: 11@0", "20: 21@0"]);
        expect(root.querySelector('.rd-band[data-sprint="F#a"] .rd-lb-toggle')).toBeNull();
        expect(root.querySelector('.rd-band[data-sprint="F#b"] .rd-lb-head .rd-lb-toggle')).not.toBeNull();
        // A parent in another band is in the query, so its crumb does not say it is outside.
        const crumbs = Array.from(root.querySelectorAll<HTMLElement>('.rd-band[data-sprint="F#b"] .rd-lb-crumb'));
        expect(crumbs.map((c) => c.classList.contains("is-outside"))).toEqual([false, true]);
        expect(rowNums().filter((n) => n === "10")).toHaveLength(1);
    });

    it("keeps today's list form inside a band: a parent in the same band is a row, its children indented (AC3, D7)", async () => {
        await open([
            { n: 1, title: "Initiative" },
            { n: 2, parent: 1, sprints: [inA] },
            { n: 3, parent: 2, sprints: [inA] },
            { n: 4, parent: 2, sprints: [inA] },
        ]);
        expect(band("F#a")).toEqual(["1: 2@0 3@1 4@1"]);
        const row = (n: number): HTMLElement => root.querySelector<HTMLElement>(`.rd-band[data-sprint="F#a"] .rd-lb-row[data-num="${n}"]`)!;
        expect(row(2).style.paddingLeft).toBe("calc(2px + 1 * var(--rd-space-8))");
        expect(row(3).style.paddingLeft).toBe("calc(2px + 2 * var(--rd-space-8))");
    });

    it("uses one rendered level for a header row, regardless of its ancestor count", async () => {
        await open([
            { n: 1, state: "CLOSED" },
            { n: 2, parent: 1, state: "CLOSED" },
            { n: 3, parent: 2, sprints: [inA] },
            { n: 4, parent: 3, sprints: [inA] },
            { n: 5, sprints: [inA] },
            { n: 6, parent: 5, sprints: [inA] },
        ]);
        const a = root.querySelector<HTMLElement>('.rd-band[data-sprint="F#a"]')!;
        const row = (n: number): HTMLElement => a.querySelector<HTMLElement>(`.rd-lb-row[data-num="${n}"]`)!;
        expect(band("F#a")).toEqual(["1>2: 3@0 4@1", "5@0", "6@1"]);
        expect(row(3).style.paddingLeft).toBe("calc(2px + 1 * var(--rd-space-8))");
        expect(row(4).style.paddingLeft).toBe("calc(2px + 2 * var(--rd-space-8))");
        expect(row(5).style.paddingLeft).toBe("calc(2px + 0 * var(--rd-space-8))");
        expect(row(6).style.paddingLeft).toBe("calc(2px + 1 * var(--rd-space-8))");
        expect(row(5).firstElementChild?.classList.contains("rd-lb-toggle")).toBe(true);
        expect(row(4).firstElementChild?.classList.contains("rd-lb-toggle-space")).toBe(true);
    });

    it("indents a header row beneath its parent row in the same band", async () => {
        await open([
            { n: 112 },
            { n: 306, parent: 112, sprints: [inA] },
            { n: 489, parent: 306 },
        ]);
        const sheet = root.querySelector<HTMLElement>(".rd-sheet")!;
        expect(Array.from(sheet.querySelectorAll<HTMLElement>(".rd-lb-row"), (row) => row.dataset.num)).toEqual(["112", "489"]);
        const header = sheet.querySelector<HTMLElement>(".rd-lb-head")!;
        expect(header.querySelector(".rd-lb-crumb")?.getAttribute("data-num")).toBe("306");
        expect(header.style.paddingLeft).toBe("calc(2px + 16px + var(--rd-space-2) + 1 * var(--rd-space-8))");
    });

    it("fails the load rather than misplace an issue whose project values were not all returned (G24)", async () => {
        await open([{ n: 1, sprints: [inA], moreValues: true }]);
        expect(root.querySelector(".rd-band")).toBeNull();
        expect(Array.from(root.querySelectorAll("button")).filter((b) => b.textContent === "Try again")).toHaveLength(1);
    });

    it("sends no issue data to the backend (G7)", async () => {
        const gateway = await open([{ n: 1, title: "Secret title", sprints: [inA] }]);
        expect(JSON.stringify(gateway.backend)).not.toContain("Secret title");
    });
});
