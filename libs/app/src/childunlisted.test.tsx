// @vitest-environment jsdom
// Epic #373, story #375: open children missing from the GitHub project follow their parent.
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo, type RepoStore } from "./repo.tsx";
import { createSignInController, type SignInController } from "./signin.ts";
import { fakeGitHub, idOf, type FakeGitHub, type FakeItem, type FakeIssue, type FakeOptions } from "./testing/fakegraph.ts";
import { dragOnto } from "./testing/drag.ts";
import { MOVE_PATH } from "./moves.ts";
import { clearGroomingCache } from "./groomingcache.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const GADGETS: Repo = { owner: "acme", name: "gadgets", url: "https://github.com/acme/gadgets" };
const sprint = (id: string, start: string, end: string, origin: string = "github") => ({ id, field: "F", iteration: id, name: `Sprint ${id}`, start, end, origin });
// On screen: a, b, c, then the side sheet ("none").
const SPRINTS = [sprint("a", "2099-01-05", "2099-01-18"), sprint("b", "2099-01-19", "2099-02-01"), sprint("c", "2099-02-02", "2099-02-15")];
const id = (n: number): string => idOf("acme/widgets", n);
const inSprint = (s: string): Pick<FakeIssue, "sprints"> => ({ sprints: [["P", "F", s]] });
// An issue the backlog does not return: it is not in the linked project.
const out = (n: number, parent: number | string, extra: Partial<FakeIssue> = {}): FakeIssue => ({ n, parent, inQuery: false, title: `Out ${n}`, ...extra });

let root: HTMLElement;
let unmount: (() => void) | undefined;
let prefs: PreferenceStore;
let repos: RepoStore;
let signIn: SignInController;
let who: string | null;
const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
async function settle(): Promise<void> {
    for (let i = 0; i < 12; i++) {
        await flush();
    }
}

beforeEach(() => {
    clearGroomingCache();
    root = document.createElement("div");
    document.body.appendChild(root);
    const stored: Record<string, unknown> = showAllBands();
    prefs = { get: async (k: string) => stored[k], set: async (k: string, v: unknown) => void (stored[k] = v) };
    who = "ada";
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
});

async function mount(gateway: FakeGitHub): Promise<void> {
    unmount?.();
    root.innerHTML = "";
    repos = createRepoStore(WIDGETS);
    signIn = createSignInController({ status: async () => who, signIn: async () => ({ login: "ada" }) });
    await act(async () => {
        unmount = await mountApp(root, { initialPage: "grooming", prefs, signIn, gateway, repo: repos });
    });
    await settle();
}

async function open(issues: FakeIssue[], o: Partial<FakeOptions> & { assignments?: Record<string, string | null> } = {}): Promise<FakeGitHub> {
    const { assignments, ...rest } = o;
    const gateway = fakeGitHub({ issues, sync: { source: { project: "P", field: "F" }, sprints: SPRINTS, milestones: [], mayEdit: true, assignments }, ...rest });
    await mount(gateway);
    return gateway;
}

const $ = <T extends Element>(sel: string): T | null => root.querySelector<T>(sel);
const band = (key: string): HTMLElement => (key === "none" ? $<HTMLElement>(".rd-sheet")! : $<HTMLElement>(`.rd-band[data-sprint="${key}"]`)!);
const rowsIn = (key: string): string[] => Array.from(band(key).querySelectorAll<HTMLElement>(".rd-lb-row"), (r) => r.dataset.num!);
const row = (n: number): HTMLElement => $<HTMLElement>(`.rd-lb-row[data-num="${n}"]`)!;
const drag = (n: number, to: string): Promise<unknown> => dragOnto(row(n), band(to), settle);
const moves = (g: FakeGitHub): { issue: string; sprint: string | null }[] => g.backend.filter((r) => r.path === MOVE_PATH).map((r) => r.body as { issue: string; sprint: string | null });
// The saves in the order they were sent, as [number, sprint].
const sent = (g: FakeGitHub): [number, string | null][] => moves(g).map((m) => [Number(m.issue.split("#")[1]), m.sprint]);
const savedNums = (g: FakeGitHub): number[] => sent(g).map(([n]) => n).sort((a, b) => a - b);
const lastSprint = (g: FakeGitHub, n: number): string | null | undefined => sent(g).filter(([x]) => x === n).at(-1)?.[1];
const text = (): string => Array.from(root.querySelectorAll(".rd-bands__notice"), (e) => e.textContent).join(" ");

// Holds answers until the test releases them.
function held(): { wait: () => Promise<undefined>; release: () => Promise<void>; size: () => number } {
    const waiting: (() => void)[] = [];
    return {
        wait: () => new Promise<undefined>((resolve) => void waiting.push(() => resolve(undefined))),
        release: async () => {
            waiting.shift()?.();
            await settle();
        },
        size: () => waiting.length,
    };
}

// The same fake, with the two REST reads the issue sheet makes of issue 1 and its one child, 3.
function withSheet(gateway: FakeGitHub): FakeGitHub {
    const request = gateway.request;
    gateway.request = async (r: GitHubRequest): Promise<GitHubResult> => {
        if (r.to !== "backend" && r.path === "/repos/acme/widgets/issues/1") {
            return { ok: true, status: 200, body: { number: 1, node_id: id(1), title: "Parent", state: "open", body_html: "", sub_issues_summary: { total: 1 } } };
        }
        if (r.to !== "backend" && r.path === "/repos/acme/widgets/issues/1/sub_issues") {
            return { ok: true, status: 200, body: [{ node_id: id(3), number: 3, title: "Out 3", state: "open", html_url: "https://github.com/acme/widgets/issues/3", repository_url: "https://api.github.com/repos/acme/widgets" }] };
        }
        return request(r);
    };
    return gateway;
}

async function addAll(): Promise<void> {
    await act(async () => void row(1).querySelector<HTMLElement>("a.rd-ref")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 })));
    await settle();
    const button: HTMLButtonElement = Array.from(root.querySelectorAll<HTMLButtonElement>(".rd-issue-sheet button")).find((b) => b.textContent!.startsWith("Add all to"))!;
    await act(async () => void button.click());
    await settle();
}

async function goTo(page: string): Promise<void> {
    await act(async () => void $<HTMLElement>(`[data-label="${page}"]`)!.click());
    await settle();
}

// Holds each save of the named issues until the test answers it by number.
function answers(...held: number[]): { move: NonNullable<FakeOptions["move"]>; answer: (n: number, result?: GitHubResult) => Promise<void> } {
    const waiting: Map<string, (result: GitHubResult | undefined) => void> = new Map();
    return {
        move: (r) => {
            const issue: string = (r.body as { issue: string }).issue;
            return held.some((n) => id(n) === issue) ? new Promise((resolve) => void waiting.set(issue, resolve)) : undefined;
        },
        answer: async (n, result) => {
            waiting.get(id(n))!(result);
            await settle();
        },
    };
}
const REFUSED: GitHubResult = { ok: false, kind: "rate-limit" };

// Parent 1 in a, with a listed child (2) and unlisted ones below it at every kind of place.
const TREE: FakeIssue[] = [
    { n: 1, title: "Parent", ...inSprint("a") },
    { n: 2, title: "Listed", parent: 1, ...inSprint("a") },
    out(3, 1),
    out(4, 3),
    out(5, 1, { state: "CLOSED" }),
    out(6, 5),
    out(7, 2),
];

describe("open children missing from the GitHub project follow their parent (story #375)", () => {
    it("saves each open unlisted child with no sprint, at any depth and below a closed issue (375:AC1, 373:G1, 373:G6)", async () => {
        const gateway = await open(TREE);
        await drag(1, "c");
        expect(savedNums(gateway)).toEqual([1, 2, 3, 4, 6, 7]);
        expect(moves(gateway).every((m) => m.sprint === "c")).toBe(true);
    });

    it("sends the listed saves first and the unlisted ones after them (373:G18)", async () => {
        const gateway = await open(TREE);
        await drag(1, "c");
        expect(sent(gateway).slice(0, 2).map(([n]) => n)).toEqual([1, 2]);
    });

    it("shows a child added to the project in that sprint's band after a reload (375:AC1, 373:G6)", async () => {
        const items: FakeItem[] = [1, 2];
        const gateway = fakeGitHub({
            issues: [TREE[0]!, TREE[1]!, out(3, 1)],
            projectItems: { P: items },
            sync: { source: { project: "P", field: "F" }, backlogProject: "P", sprints: SPRINTS, milestones: [], mayEdit: true },
            move: (r: GitHubRequest): undefined => {
                if ((r.body as { issue: string }).issue === id(3)) {
                    items.push(3);
                }
                return undefined;
            },
        });
        await mount(gateway);
        expect(row(3)).toBeNull();
        await drag(1, "c");
        clearGroomingCache();
        await mount(gateway);
        expect(rowsIn("c")).toContain("3");
    });

    it("leaves an unlisted child in another sprint and does not read below it (373:G2)", async () => {
        const gateway = await open([TREE[0]!, out(3, 1, inSprint("b")), out(4, 3), out(8, 1, inSprint("a"))]);
        await drag(1, "c");
        expect(savedNums(gateway)).toEqual([1, 8]);
        const read: string[] = gateway.childReads.flatMap((r) => (r.body as { variables: { ids: string[] } }).variables.ids);
        expect(read).not.toContain(id(3));
    });

    it("compares an unlisted child with the Raiden sprint saved for it when it has no iteration (373:G1, 373:G2)", async () => {
        const raiden = [sprint("r", "2099-03-02", "2099-03-15", "raiden"), sprint("s", "2099-03-16", "2099-03-29", "raiden")];
        const gateway = fakeGitHub({
            issues: [{ n: 1, title: "Parent" }, out(3, 1), out(4, 1)],
            sync: { source: { project: "P", field: "F" }, sprints: [...SPRINTS, ...raiden], milestones: [], mayEdit: true, assignments: { [id(1)]: "r", [id(3)]: "r", [id(4)]: "s" } },
        });
        await mount(gateway);
        await drag(1, "c");
        expect(savedNums(gateway)).toEqual([1, 3]);
    });

    it("never saves a closed child, and follows the open one below it (375:AC2, 373:G3)", async () => {
        const gateway = await open([TREE[0]!, out(5, 1, { state: "CLOSED", ...inSprint("a") }), out(6, 5, inSprint("a"))]);
        await drag(1, "c");
        expect(savedNums(gateway)).toEqual([1, 6]);
    });

    it("does not save, and so does not add, a child that is not in the project on a move to no sprint (375:AC3, 373:G21)", async () => {
        const gateway = await open([TREE[0]!, out(3, 1)]);
        await drag(1, "none");
        expect(savedNums(gateway)).toEqual([1]);
    });

    it("asks GitHub for children also when the moved issue shows none (373:G7)", async () => {
        const gateway = await open([{ n: 1, title: "Leaf", ...inSprint("a") }]);
        await drag(1, "c");
        const read: string[] = gateway.childReads.flatMap((r) => (r.body as { variables: { ids: string[] } }).variables.ids);
        expect(read).toEqual([id(1)]);
    });

    it("asks for a move by keyboard too, and takes the unlisted child along (373:G5, 373:G7)", async () => {
        const gateway = await open([TREE[0]!, out(3, 1)]);
        const link: HTMLElement = row(1).querySelector<HTMLElement>(".rd-ref")!;
        await act(async () => {
            link.focus();
            link.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", altKey: true, shiftKey: true, bubbles: true, cancelable: true }));
        });
        await settle();
        expect(lastSprint(gateway, 3)).toBe("b");
    });

    it("leaves the drop on the parent's own band without a child read (373:G17)", async () => {
        const gateway = await open([TREE[0]!, TREE[1]!, out(3, 1)]);
        await drag(1, "a");
        expect(gateway.childReads).toEqual([]);
        expect(moves(gateway)).toEqual([]);
    });

    it("has the parent's last sprint after two quick moves, in the order they were made (373:G4, 373:G8)", async () => {
        const reads = held();
        const gateway = await open([TREE[0]!, out(3, 1, inSprint("a")), out(4, 3)], { children: () => reads.wait() });
        await drag(1, "b");
        await drag(1, "c");
        // The second move waits for the first one's decision.
        expect(reads.size()).toBe(1);
        for (let i = 0; i < 8; i++) {
            await reads.release();
        }
        expect(lastSprint(gateway, 3)).toBe("c");
        expect(lastSprint(gateway, 4)).toBe("c");
    });

    it("has the last sprint also when the first move's child save is still pending (373:G8)", async () => {
        const saves = held();
        const gateway = await open([TREE[0]!, out(3, 1)], { move: (r) => ((r.body as { issue: string }).issue === id(3) ? saves.wait() : undefined) });
        await drag(1, "b");
        await drag(1, "c");
        // One save of the child at a time.
        expect(sent(gateway).filter(([n]) => n === 3)).toEqual([[3, "b"]]);
        await saves.release();
        await saves.release();
        expect(sent(gateway).filter(([n]) => n === 3)).toEqual([[3, "b"], [3, "c"]]);
    });

    it("does not replace a sprint the lead gave a child after the move (373:G9)", async () => {
        const reads = held();
        let holding: boolean = false;
        const gateway = await open(
            [TREE[0]!, out(2, 1, { ...inSprint("a"), inQuery: true }), out(3, 2)],
            { children: () => (holding ? reads.wait() : undefined) },
        );
        holding = true;
        await drag(1, "c");
        holding = false;
        // The lead moves the listed child while the first move still reads.
        await drag(2, "b");
        for (let i = 0; i < 6; i++) {
            await reads.release();
        }
        expect(lastSprint(gateway, 2)).toBe("b");
        expect(lastSprint(gateway, 3)).toBe("b");
    });

    it("does not replace the sprint the lead gave a child in the issue sheet after the move (373:G9)", async () => {
        const reads = held();
        const gateway = withSheet(fakeGitHub({ issues: [TREE[0]!, out(3, 1)], sync: { source: { project: "P", field: "F" }, sprints: SPRINTS, milestones: [], mayEdit: true }, children: () => reads.wait() }));
        await mount(gateway);
        await drag(1, "c");
        await drag(1, "b");
        await addAll();
        for (let i = 0; i < 4; i++) {
            await reads.release();
        }
        expect(sent(gateway).filter(([n]) => n === 3)).toEqual([[3, "b"]]);
    });

    it("sends the issue sheet's save only after the move's save of that child has ended (373:G9)", async () => {
        const saves = held();
        const gateway = withSheet(fakeGitHub({
            issues: [TREE[0]!, out(3, 1)],
            sync: { source: { project: "P", field: "F" }, sprints: SPRINTS, milestones: [], mayEdit: true },
            move: (r) => ((r.body as { issue: string }).issue === id(3) ? saves.wait() : undefined),
        }));
        await mount(gateway);
        await drag(1, "c");
        await addAll();
        expect(sent(gateway).filter(([n]) => n === 3)).toHaveLength(1);
        await saves.release();
        expect(sent(gateway).filter(([n]) => n === 3)).toHaveLength(2);
    });

    it("names a child it could not save, by number and reason, and keeps every other move (375:AC4, 373:G11, 373:G19)", async () => {
        const gateway = await open(TREE, { move: (r) => ((r.body as { issue: string }).issue === id(3) ? { ok: false, kind: "rate-limit" } : undefined) });
        await drag(1, "c");
        expect(text()).toContain("The move of #3 was not saved. GitHub's rate limit was reached.");
        expect(savedNums(gateway)).toEqual([1, 2, 3, 4, 6, 7]);
        expect(rowsIn("c")).toEqual(["1", "2"]);
    });

    it("names listed and unlisted failures of one move together (373:G11)", async () => {
        await open(TREE, { move: (r) => ([id(2), id(4)].includes((r.body as { issue: string }).issue) ? { ok: false, kind: "network" } : undefined) });
        await drag(1, "c");
        expect(text()).toContain("The moves of #2 and #4 were not saved. Raiden's backend is unavailable.");
    });

    it("names a child of another repository that is not in the project, with its repository (375:AC4, 373:G11, 373:G14)", async () => {
        const gateway = await open([TREE[0]!, out(9, "acme/widgets#1", { repo: "acme/other" })], {
            move: (r) => ((r.body as { issue: string }).issue === idOf("acme/other", 9) ? { ok: false, kind: "other", reason: "unknown-issue" } : undefined),
        });
        await drag(1, "c");
        expect(text()).toContain("The move of #9 (acme/other) was not saved. It is in another repository and not in the linked project.");
        expect(rowsIn("c")).toEqual(["1"]);
        expect(moves(gateway)).toHaveLength(2);
    });

    const FAILED_READS: [string, GitHubResult][] = [
        ["a network failure", { ok: false, kind: "network" }],
        ["a rate limit", { ok: true, status: 200, body: { data: null, errors: [{ type: "RATE_LIMITED" }] } }],
        ["an answer with errors and no issues", { ok: true, status: 200, body: { data: { nodes: [null] }, errors: [{ type: "FORBIDDEN" }] } }],
    ];
    for (const [what, answer] of FAILED_READS) {
        it(`moves the listed children and says others may be left behind after ${what} (375:AC5, 373:G12)`, async () => {
            const gateway = await open(TREE, { children: () => answer });
            await drag(1, "c");
            expect(savedNums(gateway)).toEqual([1, 2]);
            expect(rowsIn("c")).toEqual(["1", "2"]);
            expect(text()).toContain("Other children may have been left behind.");
        });
    }

    it("says others may be left behind when GitHub counts more sub-issues than it lists, and moves those it lists (373:G12)", async () => {
        const gateway = await open([{ ...TREE[0]!, moreChildren: true }, out(3, 1)]);
        await drag(1, "c");
        expect(savedNums(gateway)).toEqual([1, 3]);
        expect(text()).toContain("Other children may have been left behind.");
    });

    it("changes no child whose sprint could not be read, and nothing below it (373:G12)", async () => {
        const gateway = await open([TREE[0]!, out(3, 1, { moreValues: true }), out(4, 3)]);
        await drag(1, "c");
        expect(savedNums(gateway)).toEqual([1]);
        expect(text()).toContain("Other children may have been left behind.");
    });

    it("keeps the status line active from the move until the read and every save have ended (373:G13)", async () => {
        const reads = held();
        const saves = held();
        await open([TREE[0]!, out(3, 1)], { children: () => reads.wait(), move: () => saves.wait() });
        await drag(1, "c");
        expect(text()).toContain("Checking for other children…");
        await saves.release();
        expect(text()).toContain("Checking for other children…");
        await reads.release();
        await reads.release();
        expect(text()).toContain("Saving 1 move…");
        await saves.release();
        expect(text()).not.toContain("Saving");
        expect(text()).not.toContain("Checking");
    });

    it("keeps reading and saving for the move's repository after the lead switches (373:G13, 373:G18)", async () => {
        const reads = held();
        const gateway = await open([TREE[0]!, out(3, 1)], { children: () => reads.wait() });
        await drag(1, "c");
        await act(async () => void repos.set(GADGETS));
        await settle();
        await reads.release();
        await reads.release();
        const save: GitHubRequest = gateway.backend.filter((r) => r.path === MOVE_PATH).at(-1)!;
        expect(save.body).toEqual({ owner: "acme", name: "widgets", issue: id(3), sprint: "c" });
    });

    for (const [what, next] of [["signs out", null], ["changes", "bob"]] as const) {
        it(`starts no further save once the person ${what} (373:G16)`, async () => {
            const reads = held();
            const gateway = await open([TREE[0]!, out(3, 1)], { children: () => reads.wait() });
            await drag(1, "c");
            who = next;
            await act(async () => void signIn.check());
            await settle();
            // The same person back again does not revive the old search.
            who = "ada";
            await act(async () => void signIn.check());
            await settle();
            await reads.release();
            await reads.release();
            expect(savedNums(gateway)).toEqual([1]);
        });
    }

    it("never runs more than four saves at once, unlisted children included (373:G18)", async () => {
        const saves = held();
        const gateway = await open([TREE[0]!, ...[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => out(n, 1))], { move: () => saves.wait() });
        await drag(1, "c");
        for (let done = 0; done < 10; done++) {
            expect(saves.size()).toBeLessThanOrEqual(4);
            await saves.release();
        }
        expect(moves(gateway)).toHaveLength(10);
    });

    describe("what overlapping moves report (373:G11, 373:G12)", () => {
        const TWO: FakeIssue[] = [TREE[0]!, out(3, 1), out(4, 1), { n: 10, title: "Second", ...inSprint("a") }, out(11, 10)];

        it("names the failed children of every overlapping move, in whatever order they fail (373:G11)", async () => {
            const saves = answers(3, 4, 11);
            await open(TWO, { move: saves.move });
            await drag(1, "b");
            await drag(10, "c");
            await saves.answer(3, REFUSED);
            await saves.answer(11, REFUSED);
            await saves.answer(4, REFUSED);
            expect(text()).toContain("The moves of #3, #11 and #4 were not saved. GitHub's rate limit was reached.");
        });

        it("keeps a later move's named failure when an earlier move's read ends incomplete (373:G11, 373:G12)", async () => {
            const reads = held();
            let reading: number = 0;
            await open(TWO, {
                children: async () => (reading++ === 0 ? (await reads.wait(), { ok: false, kind: "network" }) : undefined),
                move: (r) => ((r.body as { issue: string }).issue === id(10) ? REFUSED : undefined),
            });
            await drag(1, "b");
            await drag(10, "c");
            await reads.release();
            expect(text()).toContain("The move of #10 was not saved.");
            expect(text()).toContain("Other children may have been left behind.");
        });

        it("replaces the notice when a move made after everything ended fails (373:G11)", async () => {
            await open(TWO, { move: (r) => ([id(3), id(11)].includes((r.body as { issue: string }).issue) ? REFUSED : undefined) });
            await drag(1, "b");
            expect(text()).toContain("The move of #3 was not saved.");
            await drag(10, "c");
            expect(text()).toContain("The move of #11 was not saved.");
            expect(text()).not.toContain("#3");
        });
    });

    it("names a listed child of another repository with its repository (373:G11)", async () => {
        const other: string = idOf("acme/other", 9);
        await open([TREE[0]!, { n: 9, repo: "acme/other", parent: "acme/widgets#1", inQuery: true, ...inSprint("a") }], {
            move: (r) => ((r.body as { issue: string }).issue === other ? REFUSED : undefined),
        });
        expect(row(9)).not.toBeNull();
        await drag(1, "c");
        expect(text()).toContain("The move of #9 (acme/other) was not saved. GitHub's rate limit was reached.");
    });

    it("shows the running search, the pending saves and then the failure after a visit to another page (373:G11, 373:G13)", async () => {
        const reads = held();
        const saves = answers(2, 3);
        await open([TREE[0]!, TREE[1]!, out(3, 1)], { children: () => reads.wait(), move: saves.move });
        await drag(1, "c");
        await goTo("Timeline");
        await goTo("Grooming");
        expect(text()).toContain("Checking for other children…");
        expect(rowsIn("c")).toEqual(["1", "2"]);
        for (let i = 0; i < 3; i++) {
            await reads.release();
        }
        expect(text()).toContain("Saving 2 moves…");
        await saves.answer(2);
        expect(text()).toContain("Saving 1 move…");
        await saves.answer(3, REFUSED);
        expect(text()).toContain("The move of #3 was not saved. GitHub's rate limit was reached.");
        expect(rowsIn("c")).toEqual(["1", "2"]);
    });

    it("names a child that failed while the lead was on another page (373:G11, 373:G13)", async () => {
        const saves = answers(3);
        await open([TREE[0]!, out(3, 1)], { move: saves.move });
        await drag(1, "c");
        await goTo("Timeline");
        await saves.answer(3, REFUSED);
        await goTo("Grooming");
        expect(text()).toContain("The move of #3 was not saved.");
    });

    it("does not report a move once the lead switched repository on another page (373:G13)", async () => {
        const saves = answers(3);
        await open([TREE[0]!, out(3, 1)], { move: saves.move });
        await drag(1, "c");
        await goTo("Timeline");
        await act(async () => void repos.set(GADGETS));
        await settle();
        await act(async () => void repos.set(WIDGETS));
        await settle();
        await saves.answer(3, REFUSED);
        await goTo("Grooming");
        expect(text()).not.toContain("#3");
    });

    it("takes a child along again after its skipped and failed saves, once the parent moved back (373:G1, 373:G8)", async () => {
        const saves = answers(21, 22, 23, 24);
        const others: FakeIssue[] = [21, 22, 23, 24].map((n) => ({ n, title: `Row ${n}`, ...inSprint("a") }));
        const gateway = await open([TREE[0]!, out(3, 1, inSprint("a")), ...others], {
            move: (r) => {
                const b = r.body as { issue: string; sprint: string };
                return b.issue === id(3) && b.sprint === "c" ? REFUSED : saves.move(r);
            },
        });
        // Four saves fill the limit, so the child's first save waits until the second move makes it outdated.
        for (const n of [21, 22, 23, 24]) {
            await drag(n, "b");
        }
        await drag(1, "b");
        await drag(1, "c");
        for (const n of [21, 22, 23, 24]) {
            await saves.answer(n);
        }
        expect(sent(gateway).filter(([n]) => n === 3)).toEqual([[3, "c"]]);
        await drag(1, "a");
        await drag(1, "b");
        expect(lastSprint(gateway, 3)).toBe("b");
    });
});
