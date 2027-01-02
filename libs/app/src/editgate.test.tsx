// @vitest-environment jsdom
// The edit gate (epic #253, story #255): while the page shows last-seen data, no write is possible.
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, idOf, type FakeGitHub, type FakeIssue } from "./testing/fakegraph.ts";
import type { GitHubGateway } from "./gateway.ts";
import { SYNC_PATH } from "./groomingsync.ts";
import { MOVE_PATH } from "./moves.ts";
import { clearGroomingCache } from "./groomingcache.ts";
import type { SavedCopyStore } from "./savedcopy.ts";
import { dragOnto } from "./testing/drag.ts";
import { editsOpen, WAITING_NOTE, type RefreshState } from "./editgate.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const sprint = (id: string, start: string, end: string): Record<string, unknown> => ({ id, field: "F", iteration: id, name: `Sprint ${id}`, start, end, origin: "github" });
const ISSUES: FakeIssue[] = [
    { n: 1, title: "In a", sprints: [["P", "F", "a"]] },
    { n: 3, title: "Loose" },
];
const backend = (mayEdit: boolean = true, issues: FakeIssue[] = ISSUES): FakeGitHub =>
    fakeGitHub({
        issues,
        sync: { source: { project: "P", field: "F" }, sprints: [sprint("a", "2026-10-05", "2026-10-18"), sprint("b", "2026-10-19", "2026-11-01")], milestones: [], goals: { a: "Goal" }, mayEdit },
    });

function memory(): SavedCopyStore & { data: Map<string, unknown> } {
    const data = new Map<string, unknown>();
    return {
        build: "b1",
        data,
        get: async (k: string) => (data.has(k) ? structuredClone(data.get(k)) : undefined),
        put: async (k: string, v: unknown) => void data.set(k, structuredClone(v)),
        delete: async (k: string) => void data.delete(k),
        keys: async () => [...data.keys()],
        clear: async () => data.clear(),
    };
}

// A gateway in front of a fake: while held, each read of the visit is answered only on release.
function remote(backing: FakeGitHub) {
    const flags = { hold: null as Promise<void> | null, release: (): void => undefined, failSync: false, writes: [] as GitHubRequest[] };
    const gateway: GitHubGateway = {
        async request(request: GitHubRequest): Promise<GitHubResult> {
            // The issue sheet's own reads: the issue and its one child, #31.
            if (request.to !== "backend" && /^\/repos\/[^/]+\/[^/]+\/issues\/\d+$/.test(request.path)) {
                return { ok: true, status: 200, body: { number: 4, title: "Parent", state: "open", state_reason: null, body_html: "<p>Body</p>", html_url: "x", sub_issues_summary: { total: 1, completed: 0, percent_completed: 0 } } };
            }
            if (request.to !== "backend" && /\/sub_issues$/.test(request.path)) {
                return {
                    ok: true,
                    status: 200,
                    body: [{ node_id: idOf("acme/widgets", 31), number: 31, title: "Child 31", state: "open", html_url: "https://github.com/acme/widgets/issues/31", repository_url: "https://api.github.com/repos/acme/widgets" }],
                };
            }
            // The choice read (story #294) only asks; it is no write.
            if (request.to === "backend" && request.path !== SYNC_PATH && request.path !== "/grooming/choice") {
                flags.writes.push(request);
                return backing.request(request);
            }
            if (flags.failSync && request.to === "backend" && request.path === SYNC_PATH) {
                return { ok: false, kind: "network" } as GitHubResult;
            }
            const answer: Promise<GitHubResult> = backing.request(request);
            if (flags.hold !== null) {
                await flags.hold;
            }
            return answer;
        },
    };
    return {
        gateway,
        flags,
        hold: (): void => void (flags.hold = new Promise<void>((resolve) => (flags.release = resolve))),
        release: (): void => {
            flags.release();
            flags.hold = null;
        },
    };
}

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
    vi.restoreAllMocks();
});

async function visit(gateway: GitHubGateway, saved: SavedCopyStore): Promise<void> {
    unmount?.();
    root.innerHTML = "";
    clearGroomingCache();
    await act(async () => {
        unmount = await mountApp(root, {
            initialPage: "grooming",
            prefs,
            saved,
            signIn: createSignInController({ status: async () => "ada", signIn: async () => ({ login: "ada" }) }),
            gateway,
            repo: createRepoStore(WIDGETS),
        });
    });
    await settle();
}
// Saves a copy of a fresh visit, then returns to a visit whose reads are held.
async function lastSeen(opts: { mayEdit?: boolean; fail?: boolean; issues?: FakeIssue[] } = {}) {
    const server = remote(backend(opts.mayEdit ?? true, opts.issues));
    const saved = memory();
    await visit(server.gateway, saved);
    expect(saved.data.size).toBe(1);
    if (opts.fail) {
        server.flags.failSync = true;
    } else {
        server.hold();
    }
    server.flags.writes.length = 0;
    await visit(server.gateway, saved);
    return { server, saved };
}
const row = (n: number): HTMLElement => root.querySelector<HTMLElement>(`.rd-lb-row[data-num="${n}"]`)!;
const band = (id: string): HTMLElement => root.querySelector<HTMLElement>(`.rd-band[data-sprint="${id}"]`)!;
const goal = (): HTMLTextAreaElement | null => root.querySelector<HTMLTextAreaElement>('textarea[aria-label="Sprint goal for Sprint a"]');

describe("the edit gate rule", () => {
    it("opens only for an editor with no refresh pending, for every combination (253:G9, 253:G10)", () => {
        const refreshes: RefreshState[] = [null, { status: "running" }, { status: "failed", cause: "network" }];
        for (let i = 0; i < 300; i++) {
            const mayEdit: boolean = i % 2 === 0;
            const refresh: RefreshState = refreshes[i % 3]!;
            expect(editsOpen(mayEdit, refresh)).toBe(mayEdit && refresh === null);
        }
    });
});

describe("the page with the edit gate shut", () => {
    it("starts no drag and sends no write while last-seen data shows (253:G9)", async () => {
        const { server } = await lastSeen();
        expect(row(3)).toBeTruthy();
        expect(row(3).getAttribute("draggable")).toBeNull();
        expect(row(1).getAttribute("draggable")).toBeNull();
        await dragOnto(row(3), band("a"), settle);
        expect(server.flags.writes).toEqual([]);
        expect(root.querySelector('.rd-band[data-sprint="a"] .rd-lb-row[data-num="3"]')).toBeNull();
    });

    it("does nothing on a keyboard move or reorder and sends nothing (253:G9)", async () => {
        const { server } = await lastSeen();
        const before: string = root.innerHTML;
        for (const shiftKey of [false, true]) {
            await act(async () => {
                row(3).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", altKey: true, shiftKey, bubbles: true, cancelable: true }));
            });
        }
        await settle();
        expect(root.querySelector('.rd-band[data-sprint="a"] .rd-lb-row[data-num="3"]')).toBeNull();
        expect(server.flags.writes).toEqual([]);
        expect(root.innerHTML).toBe(before);
    });

    it("offers no goal, sprint or milestone edit while last-seen data shows (253:G9)", async () => {
        await lastSeen();
        expect(goal()).toBeNull();
        expect(root.textContent).toContain("Goal");
        expect(root.textContent).not.toContain("New milestone");
        expect(root.querySelector('button[aria-label^="Edit"]')).toBeNull();
        expect(root.textContent).not.toMatch(/New sprint/);
    });

    it("keeps the gate shut after a failed refresh (253:G9)", async () => {
        const { server } = await lastSeen({ fail: true });
        expect(row(3)).toBeTruthy();
        expect(row(3).getAttribute("draggable")).toBeNull();
        await dragOnto(row(3), band("a"), settle);
        expect(server.flags.writes).toEqual([]);
    });

    it("offers no Add all in the issue sheet while last-seen data shows, also after a failed refresh, and sends no move (253:G9)", async () => {
        const parent: FakeIssue[] = [{ n: 4, title: "Parent", sprints: [["P", "F", "a"]] }, { n: 31, title: "Child 31" }];
        const addAll = (): HTMLButtonElement | null => root.querySelector<HTMLButtonElement>(".rd-issue-sheet__subissues button");
        const openSheet = async (): Promise<void> => {
            const link: HTMLAnchorElement = root.querySelector<HTMLAnchorElement>('.rd-lb-row[data-num="4"] a.rd-ref')!;
            await act(async () => void link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 })));
            await settle();
        };
        for (const fail of [false, true]) {
            const { server } = await lastSeen({ issues: parent, fail });
            await openSheet();
            expect(root.querySelector(".rd-issue-sheet")?.textContent).toContain("Child 31");
            expect(addAll()).toBeNull();
            expect(server.flags.writes.filter((r: GitHubRequest) => r.path === MOVE_PATH)).toEqual([]);
            if (!fail) {
                server.release();
                await settle();
                expect(addAll()?.textContent).toBe("Add all to Sprint a");
            }
        }
    });

    it("turns moves on by itself when the fresh answers arrive, and a move then saves (253:G10)", async () => {
        const { server } = await lastSeen();
        expect(row(3).getAttribute("draggable")).toBeNull();
        server.release();
        await settle();
        expect(row(3).getAttribute("draggable")).toBe("true");
        expect(goal()).not.toBeNull();
        await dragOnto(row(3), band("a"), settle);
        expect(server.flags.writes.length).toBeGreaterThan(0);
        expect(root.querySelector('.rd-band[data-sprint="a"] .rd-lb-row[data-num="3"]')).not.toBeNull();
    });

    it("changes no list during a drag, because no read runs once moves are on (253:G10)", async () => {
        const { server } = await lastSeen();
        server.release();
        await settle();
        const reads: string[] = [];
        const dragStart = new Event("dragstart", { bubbles: true, cancelable: true });
        Object.defineProperty(dragStart, "dataTransfer", { value: { setData: () => undefined, effectAllowed: "" } });
        const before: string = root.innerHTML;
        const spy = vi.spyOn(server.gateway, "request").mockImplementation(async (r: GitHubRequest) => (reads.push(String(r.to)), { ok: false, kind: "network" } as GitHubResult));
        await act(async () => {
            row(3).dispatchEvent(dragStart);
        });
        await settle();
        await act(async () => void (await new Promise((r) => setTimeout(r, 50))));
        expect(spy).not.toHaveBeenCalled();
        expect(reads).toEqual([]);
        expect(root.innerHTML).toBe(before);
        expect(root.textContent).not.toContain("Refreshing");
    });

    it("tells an editor on hover and on focus that moves wait for the refresh, and screen readers get the text (253:G11)", async () => {
        await lastSeen();
        const r: HTMLElement = row(3);
        expect(r.getAttribute("aria-description")).toBe(WAITING_NOTE);
        const wrap: HTMLElement = r.querySelector<HTMLElement>(".rd-tooltip-wrap")!;
        await act(async () => {
            wrap.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
            wrap.dispatchEvent(new Event("mouseenter"));
        });
        expect(wrap.querySelector(".rd-tooltip")?.textContent).toBe(WAITING_NOTE);
        await act(async () => {
            wrap.dispatchEvent(new Event("mouseleave"));
        });
        expect(wrap.querySelector(".rd-tooltip")).toBeNull();
        await act(async () => {
            wrap.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
        });
        expect(wrap.querySelector(".rd-tooltip")?.textContent).toBe(WAITING_NOTE);
    });

    it("gives the waiting note to a row's focused issue link, so a screen reader user who tabs to it hears it, and drops it once fresh (253:G11)", async () => {
        const { server } = await lastSeen();
        const link: HTMLElement | null = row(3).querySelector<HTMLElement>("a.rd-ref");
        expect(link).toBeTruthy();
        expect(link!.getAttribute("aria-description")).toContain(WAITING_NOTE);
        server.release();
        await settle();
        expect(row(3).querySelector<HTMLElement>("a.rd-ref")!.getAttribute("aria-description") ?? "").not.toContain(WAITING_NOTE);
    });

    it("shows a group header's waiting note on hover and on keyboard focus of the header, and screen readers get the text (253:G11)", async () => {
        await lastSeen({ issues: [{ n: 10, title: "Epic", sprints: [["P", "F", "a"]] }, { n: 11, parent: 10, sprints: [["P", "F", "b"]] }] });
        const head: HTMLElement = root.querySelector<HTMLElement>('.rd-band[data-sprint="b"] .rd-lb-head')!;
        expect(head).toBeTruthy();
        expect(head.getAttribute("aria-description")).toBe(WAITING_NOTE);
        const wrap: HTMLElement = head.closest<HTMLElement>(".rd-tooltip-wrap")!;
        expect(wrap).toBeTruthy();
        await act(async () => {
            head.focus();
            head.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
        });
        expect(wrap.querySelector(".rd-tooltip")?.textContent).toBe(WAITING_NOTE);
        await act(async () => {
            head.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
        });
        expect(wrap.querySelector(".rd-tooltip")).toBeNull();
        await act(async () => {
            wrap.dispatchEvent(new Event("mouseenter"));
        });
        expect(wrap.querySelector(".rd-tooltip")?.textContent).toBe(WAITING_NOTE);
    });

    it("gives no waiting note to a person who could never move rows, and no controls once fresh (253:G11, 253:G24)", async () => {
        await lastSeen({ mayEdit: false });
        expect(row(3).getAttribute("aria-description")).toBeNull();
        expect(row(3).getAttribute("draggable")).toBeNull();
        const { server } = await lastSeen();
        server.release();
        await settle();
        expect(row(3).getAttribute("aria-description")).toBeNull();
    });

    it("never gives a non-editor a drag, also once the fresh answers arrive (253:G24)", async () => {
        const { server } = await lastSeen({ mayEdit: false });
        server.release();
        await settle();
        expect(row(3).getAttribute("draggable")).toBeNull();
        expect(goal()).toBeNull();
    });
});

