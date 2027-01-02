// @vitest-environment jsdom
// Story #137: the issues with no sprint show in a side sheet on the right of Grooming (D1, D2, D3).
import { readFileSync } from "node:fs";
import { fileURLToPath, URL as NodeURL } from "node:url";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubRequest } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, idOf, type FakeGitHub, type FakeIssue, type FakeOptions } from "./testing/fakegraph.ts";
import { dragOnto, fire, Transfer } from "./testing/drag.ts";
import { MOVE_MARKER, MOVE_PATH } from "./moves.ts";

const CSS_TEXT: string = readFileSync(fileURLToPath(new NodeURL("./app.css", import.meta.url)), "utf8");
const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const sprint = (id: string, start: string, end: string) => ({ id, field: "F", iteration: id, name: `Sprint ${id}`, start, end, origin: "github" });
const SPRINTS = [sprint("a", "2026-10-05", "2026-10-18"), sprint("b", "2026-10-19", "2026-11-01")];
const MILESTONES = [{ id: "M_1", number: 1, title: "Someday", due: "", description: "", state: "OPEN", origin: "github" }];
const ISSUES: FakeIssue[] = [
    { n: 1, title: "Planned", sprints: [["P", "F", "a"]] },
    { n: 2, title: "Epic parent" },
    { n: 3, title: "Child of parent", parent: 2 },
    { n: 4, title: "Gone sprint", sprints: [["P", "F", "gone"]] },
    { n: 5, title: "In b", sprints: [["P", "F", "b"]] },
];
const id = (n: number): string => idOf("acme/widgets", n);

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
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1200 });
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
    vi.restoreAllMocks();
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

function live(o: Partial<FakeOptions> & { mayEdit?: boolean; assignments?: Record<string, string | null>; issues?: FakeIssue[] } = {}): FakeGitHub {
    const { mayEdit, assignments, issues, ...rest } = o;
    return fakeGitHub({
        issues: issues ?? ISSUES,
        sync: { source: { project: "P", field: "F" }, sprints: SPRINTS, milestones: MILESTONES, assignments, mayEdit: mayEdit ?? true },
        ...rest,
    });
}

const $ = <T extends Element>(sel: string): T | null => root.querySelector<T>(sel);
const $$ = <T extends Element>(sel: string): T[] => Array.from(root.querySelectorAll<T>(sel));
const sheet = (): HTMLElement | null => $<HTMLElement>(".rd-sheet");
const nums = (el: Element | null): string[] => Array.from(el?.querySelectorAll<HTMLElement>(".rd-lb-row") ?? [], (r) => r.dataset.num!);
const band = (key: string): HTMLElement => $<HTMLElement>(`.rd-band[data-sprint="${key}"]`)!;
const row = (n: number): HTMLElement => $<HTMLElement>(`.rd-lb-row[data-num="${n}"]`)!;
const link = (n: number): HTMLElement => $<HTMLElement>(`.rd-lb-row[data-num="${n}"] .rd-ref`)!;
const moves = (g: FakeGitHub): GitHubRequest[] => g.backend.filter((r) => r.path === MOVE_PATH);
async function press(n: number, k: "ArrowUp" | "ArrowDown", shift: boolean): Promise<void> {
    const el: HTMLElement = link(n);
    await act(async () => {
        el.focus();
        el.dispatchEvent(new KeyboardEvent("keydown", { key: k, altKey: true, shiftKey: shift, bubbles: true, cancelable: true }));
    });
    await settle();
}
async function filterBy(text: string): Promise<void> {
    const input: HTMLInputElement = $<HTMLInputElement>('input[aria-label="Filter backlog"]')!;
    await act(async () => {
        input.value = text;
        input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await settle();
}

describe("the side sheet of unplanned issues (story #137)", () => {
    it("lists the issues with no sprint in a side sheet right of the bands, and shows no band for them (AC1, G1, G2)", async () => {
        await open(live());
        expect(sheet()).not.toBeNull();
        expect(nums(sheet())).toEqual(["2", "3", "4"]);
        expect($('.rd-band[data-band="none"]')).toBeNull();
        expect($$(".rd-band").every((b) => b.hasAttribute("data-sprint"))).toBe(true);
        for (const n of ["2", "3", "4"]) {
            expect($$<HTMLElement>(".rd-bands .rd-lb-row").map((r) => r.dataset.num)).not.toContain(n);
        }
        // The band area comes first and the side sheet after it, so it sits on the right.
        const body: HTMLElement = $<HTMLElement>(".rd-groom__body")!;
        expect(Array.from(body.children, (c) => c.className.split(" ")[0])).toEqual(["rd-bands-scroll", "rd-divider", "rd-sheet"]);
        expect(sheet()!.getAttribute("aria-label")).toBe("Unplanned issues");
        expect(sheet()!.textContent).toMatch(/no sprint/i);
    });

    it("lists an issue whose sprint matches no sprint Raiden knows (AC2, G3)", async () => {
        await open(live());
        expect(nums(sheet())).toContain("4");
        // A saved sprint the page does not hold counts as no saved sprint, and GitHub's has none either.
        await open(live({ assignments: { [id(5)]: "unknown" }, issues: [{ n: 5, title: "x", sprints: [["P", "F", "nope"]] }] }));
        expect(nums(sheet())).toEqual(["5"]);
    });

    it("says there are no unplanned issues when every issue has a sprint (AC3, G4)", async () => {
        await open(live({ issues: [ISSUES[0]!, ISSUES[4]!] }));
        expect(nums(sheet())).toEqual([]);
        expect(sheet()!.textContent).toContain("There are no unplanned issues.");
    });

    it("says no unplanned issue matches when the text filter hides every side-sheet row (G5)", async () => {
        await open(live());
        await filterBy("Planned");
        expect(nums(sheet())).toEqual([]);
        expect(sheet()!.textContent).toContain("No unplanned issue matches the filter.");
        expect(sheet()!.textContent).not.toContain("There are no unplanned issues.");
        await filterBy("Gone");
        expect(nums(sheet())).toEqual(["4"]);
    });

    it("shows the same title, number, link, parent crumb and In GitHub flag as a band row (AC4, G6)", async () => {
        await open(live({ assignments: { [id(1)]: null }, issues: [...ISSUES, { n: 6, title: "Child of b", parent: 5 }] }));
        const r: HTMLElement = row(3);
        expect(r.closest(".rd-sheet")).not.toBeNull();
        expect(r.querySelector(".rd-ref__num")!.textContent).toBe("#3");
        expect(r.querySelector(".rd-ref__title")!.textContent).toBe("Child of parent");
        expect(r.querySelector("a.rd-ref")!.getAttribute("href")).toBe("https://github.com/acme/widgets/issues/3");
        // A parent in another band is the crumb above its child, as in a band.
        expect(row(6).closest(".rd-sheet")).not.toBeNull();
        expect(row(6).closest(".rd-lb-group")!.querySelector('.rd-lb-crumb[data-num="5"]')).not.toBeNull();
        // Epic #149, D3: GitHub's Sprint a wins over Raiden's saved no-sprint mark, so issue 1 stays
        // in a with no flag; a sheet row carries the same classes as a band row.
        expect(row(1).closest(".rd-band")).not.toBeNull();
        expect(row(1).querySelector(".rd-lb-flag")).toBeNull();
        expect(row(3).closest(".rd-sheet")).not.toBeNull();
        expect(row(3).className).toBe(row(5).className);
    });

    it("lists its issues in the order the no-sprint band used: issue numbers under the parent tree (G7)", async () => {
        await open(live({ issues: [{ n: 9, title: "Nine" }, { n: 7, title: "Seven", parent: 8 }, { n: 8, title: "Eight" }, { n: 6, title: "Six" }] }));
        expect(nums(sheet())).toEqual(["6", "8", "7", "9"]);
    });

    it("moves a side-sheet row one place with Alt+Up and Alt+Down, for a reader too, and sends no request (G8)", async () => {
        // Epic #149, D9: an editor's reorder of the side sheet is saved as one order write per
        // step, and a reader is offered no reorder, so a reader's keys send nothing and move nothing.
        const gateway = live({ mayEdit: true });
        await open(gateway);
        const before: number = gateway.requests.length;
        // Row 4 passes epic 2 with its child 3, and cannot stop between them.
        await press(4, "ArrowUp", false);
        expect(nums(sheet())).toEqual(["4", "2", "3"]);
        expect(document.activeElement).toBe(link(4));
        await press(4, "ArrowDown", false);
        expect(nums(sheet())).toEqual(["2", "3", "4"]);
        expect(gateway.requests.length).toBe(before);
        expect(gateway.backend.filter((r) => r.path === "/grooming/order").length).toBe(2);
        const reader = live({ mayEdit: false });
        await open(reader);
        const was: number = reader.backend.length + reader.requests.length;
        await press(4, "ArrowUp", false);
        expect(nums(sheet())).toEqual(["2", "3", "4"]);
        expect(reader.backend.length + reader.requests.length).toBe(was);
    });

    it("shows no sprint goal in the side sheet (G9)", async () => {
        await open(live());
        expect(sheet()!.querySelectorAll("textarea, .rd-band__goal, .rd-band__card")).toHaveLength(0);
    });

    it("shows the side sheet only after the backlog load and the sync both succeeded (G28)", async () => {
        await open(live({ sync: () => ({ ok: false, kind: "network", status: 0 }) as never }));
        expect(sheet()).toBeNull();
        let answer: () => void = () => undefined;
        const slow = live({ override: (i: number) => (i === 0 ? new Promise((r) => (answer = () => r(undefined))) : undefined) });
        await open(slow);
        expect(sheet()).toBeNull();
        answer();
        await settle();
        expect(sheet()).not.toBeNull();
    });
});

describe("clearing a sprint through the side sheet (story #137, D2)", () => {
    it("saves no sprint for a band row an editor drops on the side sheet, and keeps it there after a reload (AC5, G10, G24)", async () => {
        const gateway = live();
        await open(gateway);
        await dragOnto(row(5), sheet()!, settle);
        expect(nums(sheet())).toEqual(["5", "2", "3", "4"]);
        expect(nums(band("b"))).toEqual([]);
        expect(moves(gateway)).toEqual([{ to: "backend", path: MOVE_PATH, method: "POST", body: { owner: "acme", name: "widgets", issue: id(5), sprint: null } }]);
        await open(gateway);
        expect(nums(sheet())).toContain("5");
        expect(nums(band("b"))).toEqual([]);
    });

    it("moves a row of the last sprint band to the top of the side sheet with Alt+Shift+Down, with focus on it (AC5, G10)", async () => {
        const gateway = live();
        await open(gateway);
        await press(5, "ArrowDown", true);
        expect(nums(sheet())[0]).toBe("5");
        expect(document.activeElement).toBe(link(5));
        expect(gateway.assignments[id(5)]).toBeNull();
        await open(gateway);
        expect(nums(sheet())).toContain("5");
    });

    it("moves a side-sheet row with no anchor to the top of the last shown sprint band with Alt+Shift+Up (G11, epic #143 D6, G13)", async () => {
        const gateway = live();
        await open(gateway);
        await press(2, "ArrowUp", true);
        // Epic #143, D9: the parent takes its child along.
        expect(nums(band("b"))).toEqual(["2", "3", "5"]);
        expect(document.activeElement).toBe(link(2));
        expect(gateway.assignments[id(2)]).toBe("b");
        expect(gateway.assignments[id(3)]).toBe("b");
    });

    it("takes no drop from a reader, and no dropped text, file or link (G22, G23)", async () => {
        const reader = live({ mayEdit: false });
        await open(reader);
        await dragOnto(row(5), sheet()!, settle);
        expect(nums(band("b"))).toEqual(["5"]);
        expect(moves(reader)).toEqual([]);
        const editor = live();
        await open(editor);
        const dt = new Transfer({ [MOVE_MARKER]: id(5), "text/plain": "x" });
        await act(async () => {
            fire(sheet()!, "dragover", dt);
            fire(sheet()!, "drop", dt);
        });
        await settle();
        expect(nums(band("b"))).toEqual(["5"]);
        expect(moves(editor)).toEqual([]);
    });
});

describe("the side sheet's place at 760 pixels and wider (story #137, D3)", () => {
    function bandArea(width: number): void {
        const original = HTMLElement.prototype.getBoundingClientRect;
        vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
            return this.classList.contains("rd-bands")
                ? ({ width, left: 0, right: width, top: 0, bottom: 0, height: 0, x: 0, y: 0, toJSON() {} } as DOMRect)
                : original.call(this);
        });
    }

    it("sits right of the goal and backlog columns with a resize divider (G17)", async () => {
        await open(live());
        expect(CSS_TEXT).toMatch(/\.rd-groom__body\s*\{[^}]*display:\s*grid[^}]*grid-template-columns:\s*minmax\(0, 1fr\) 16px var\(--rd-sheet-w\)/);
        expect(CSS_TEXT).toMatch(/\.rd-sheet\s*\{[^}]*grid-column:\s*3/);
        expect($<HTMLElement>('.rd-groom__body > .rd-divider')!.getAttribute("aria-label")).toBe("Resize unplanned issues");
    });

    it("stacks the bands when the width beside the side sheet is under 760 pixels, and not otherwise (G18)", async () => {
        bandArea(700);
        await open(live());
        expect($(".rd-bands")!.classList.contains("rd-bands--stacked")).toBe(true);
        expect($(".rd-bands > .rd-divider")).toBeNull();
        vi.restoreAllMocks();
        bandArea(900);
        await open(live());
        expect($(".rd-bands")!.classList.contains("rd-bands--stacked")).toBe(false);
        expect($(".rd-bands > .rd-divider")).not.toBeNull();
    });

    it("computes the divider's default and limits from the width beside the side sheet (G18, G30)", async () => {
        bandArea(1600);
        await open(live());
        const divider: HTMLElement = $<HTMLElement>(".rd-divider")!;
        // 1600 - 400 for the goal column - 16 for the divider.
        expect(Number(divider.getAttribute("aria-valuenow"))).toBe(1184);
        expect(Number(divider.getAttribute("aria-valuemax"))).toBe(1600 - 360 - 16);
    });
});
