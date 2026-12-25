// @vitest-environment jsdom
// Story #395 (epic #364): the History tab of the Issue View sheet.
import { readFileSync } from "node:fs";
import { URL as NodeURL, fileURLToPath } from "node:url";
import { render, type VNode } from "preact";
import { useEffect, useState } from "preact/hooks";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { GatewayContext, type GitHubGateway } from "./gateway.ts";
import { IssueSheetProvider, useIssueLayout, useIssueSheet } from "./issuesheet.tsx";
import type { HistoryUpdate } from "./history.ts";

const TODAY: string = "2026-12-20";

function update(day: string, extra: Partial<HistoryUpdate> = {}): HistoryUpdate {
    return { day, engineer: 1, login: "ada", words: `words of ${day}`, nextStep: "", eta: "", blocked: false, noChange: false, ...extra };
}

let requests: GitHubRequest[];
let answers: Record<number, () => GitHubResult | Promise<GitHubResult>>;
let states: Record<number, string>;
let root: HTMLElement;

const found = (updates: HistoryUpdate[]): GitHubResult => ({ ok: true, status: 200, body: { updates } });

const gateway: GitHubGateway = {
    async request(request: GitHubRequest): Promise<GitHubResult> {
        requests.push(request);
        if (request.to === "backend") {
            return answers[(request.body as { issue: number }).issue]?.() ?? found([]);
        }
        const issue: RegExpMatchArray | null = request.path.match(/\/issues\/(\d+)$/);
        if (issue) {
            const n: number = Number(issue[1]);
            return { ok: true, status: 200, body: { node_id: `I_${n}`, number: n, title: `Issue ${n}`, state: states[n] ?? "open", body_html: "<p>Body</p>", sub_issues_summary: { total: 0 } } };
        }
        return { ok: false, kind: "other" };
    },
};

// Opens issues, and places the sheet as a column when asked, as the Grooming page does.
let openIssue: (num: number) => void;
let setColumn: (on: boolean) => void;
function Page(): VNode {
    const sheet = useIssueSheet()!;
    const layout = useIssueLayout()!;
    const [column, set] = useState<boolean>(false);
    setColumn = set;
    useEffect(() => {
        layout.host(column);
    }, [column]);
    openIssue = (num: number) => sheet.open({ repo: "acme/widgets", num, title: `Issue ${num}`, href: "x" }, document.body);
    return <div>{column && layout.sheet({ max: 700 })}</div>;
}

const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
async function settle(): Promise<void> {
    for (let i = 0; i < 6; i++) {
        await flush();
    }
}
async function mount(person: string = "ada"): Promise<void> {
    await act(async () =>
        render(
            <GatewayContext.Provider value={gateway}>
                <IssueSheetProvider person={person}>
                    <Page />
                </IssueSheetProvider>
            </GatewayContext.Provider>,
            root,
        ),
    );
    await settle();
}
const open = async (num: number = 4): Promise<void> => {
    await act(async () => openIssue(num));
    await settle();
};
const $$ = <T extends Element>(sel: string): T[] => Array.from(root.querySelectorAll<T>(sel));
const tab = (name: string): HTMLButtonElement => $$<HTMLButtonElement>('[role="tab"]').find((t) => t.textContent!.startsWith(name))!;
const selected = (): string => $$<HTMLButtonElement>('[role="tab"][aria-selected="true"]')[0]!.textContent!;
async function click(el: Element): Promise<void> {
    await act(async () => void (el as HTMLElement).click());
    await settle();
}
const panel = (): HTMLElement => root.querySelector<HTMLElement>("#rd-issue-panel-history")!;
const text = (): string => panel().textContent!;
const reads = (): GitHubRequest[] => requests.filter((r) => r.to === "backend");
const retry = (): HTMLButtonElement | undefined => $$<HTMLButtonElement>("#rd-issue-panel-history button").find((b) => b.textContent === "Try again");
const openHistory = async (num: number = 4): Promise<void> => {
    await open(num);
    await click(tab("History"));
};

beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${TODAY}T12:00:00`));
    requests = [];
    answers = {};
    states = {};
    localStorage.clear();
    sessionStorage.clear();
    root = document.createElement("div");
    document.body.appendChild(root);
    await mount();
});
afterEach(() => {
    render(null, root);
    root.remove();
    vi.useRealTimers();
});

describe("the History tab (story #395)", () => {
    it("is the fourth tab and the row of tabs wraps at the smallest width (364:G8)", async () => {
        await open();
        expect($$('[role="tab"]').map((t) => t.textContent!.replace(/\s*\d+$/, ""))).toEqual(["Overview", "Sub-issues", "Planning", "History"]);
        const css: string = readFileSync(fileURLToPath(new NodeURL("../../design-system/components.css", import.meta.url)), "utf8");
        expect(css).toMatch(/\.rd-issue-tabs \{[^}]*flex-wrap: wrap/);
    });

    it("asks for no history before the tab opens, then sends one request (364:G9)", async () => {
        await open();
        await click(tab("Planning"));
        expect(reads()).toHaveLength(0);
        await click(tab("History"));
        await click(tab("Overview"));
        await click(tab("History"));
        expect(reads()).toEqual([{ to: "backend", path: "/updates/history", method: "POST", body: { owner: "acme", name: "widgets", issue: 4, today: TODAY } }]);
    });

    it("lists days newest first with name, words, marks and next step (364:G14, 364:G15)", async () => {
        answers[4] = () =>
            found([
                update("2026-12-18", { nextStep: "Ship it", eta: "2026-12-24", blocked: true }),
                update("2026-12-22", { nextStep: "Ship it", eta: "2026-12-28", noChange: true, words: "" }),
                update("2026-12-17", { login: "bob", engineer: 2 }),
            ]);
        await openHistory();
        const days: string[] = $$("#rd-issue-panel-history .rd-history__day h3").map((h) => h.textContent!);
        expect(days).toEqual(["Sun, Dec 20", "Fri, Dec 18", "Thu, Dec 17"]);
        const entries: string[] = $$("#rd-issue-panel-history .rd-history__entry").map((e) => e.textContent!);
        expect(entries[0]).toContain("ada");
        expect(entries[0]).toContain("No change");
        expect(entries[0]).toContain("Dated Dec 22");
        expect(entries[0]).toContain("Ship it");
        expect(entries[0]).toContain("ETA Dec 28, was Dec 24");
        expect(entries[1]).toContain("Blocked");
        expect(entries[1]).toContain("words of 2026-12-18");
        expect(entries[1]).toContain("ETA Dec 24");
        expect(entries[1]).not.toContain("was");
        expect(entries[2]).toContain("bob");
        expect(entries[2]).not.toContain("ETA");
    });

    it("shows words and next steps as plain text, line breaks and spaces kept (364:G2, 364:G1)", async () => {
        const words: string = "  two  spaces\n\n<b>bold</b> [x](http://e.example) https://e.example <script>boom()</script>\ttab 🎉 ";
        const step: string = "a  <img src=x onerror=boom()>\nnext";
        answers[4] = () => found([update("2026-12-18", { words, nextStep: step, eta: "2026-12-24" })]);
        await openHistory();
        expect(panel().querySelector(".rd-history__entry .rd-history__words")!.textContent).toBe(words);
        expect(panel().querySelector(".rd-history__entry .rd-history__step")!.textContent).toBe(step);
        expect(panel().querySelectorAll("a, b, img, script")).toHaveLength(0);
        const css: string = readFileSync(fileURLToPath(new NodeURL("../../design-system/components.css", import.meta.url)), "utf8");
        expect(css).toMatch(/\.rd-history__words, \.rd-history__step \{[^}]*white-space: pre-wrap/);
    });

    it("names each running step at the top, with a passed or current ETA and the first one (364:G20)", async () => {
        answers[4] = () =>
            found([
                update("2026-12-18", { nextStep: "Write docs", eta: TODAY }),
                update("2026-12-17", { nextStep: "Write docs", eta: "2026-12-17" }),
                update("2026-12-16", { engineer: 2, login: "bob", nextStep: "Review", eta: "2026-12-15" }),
                update("2026-12-15", { engineer: 3, login: "cy", nextStep: "Deploy", eta: "2026-12-30" }),
            ]);
        await openHistory();
        const steps: string[] = $$("#rd-issue-panel-history .rd-history__now li").map((e) => e.textContent!);
        expect(steps).toHaveLength(3);
        expect(steps[0]).toMatch(/ada.*Write docs.*ETA Dec 20.*today.*First ETA Dec 17/);
        expect(steps[1]).toMatch(/bob.*Review.*ETA Dec 15.*passed/);
        expect(steps[1]).not.toContain("First");
        expect(steps[2]).toMatch(/cy.*Deploy.*ETA Dec 30/);
        expect(steps[2]).not.toMatch(/today|passed|First/);
    });

    it("names no step on a closed issue or with no running step (364:G21)", async () => {
        states[4] = "closed";
        answers[4] = () => found([update("2026-12-18", { nextStep: "Write docs", eta: TODAY })]);
        answers[5] = () => found([update("2026-12-18"), update("2026-12-17", { nextStep: "Write docs", eta: TODAY })]);
        await openHistory();
        expect(panel().querySelector(".rd-history__now")).toBeNull();
        expect(text()).toContain("Write docs");
        await openHistory(5);
        expect(panel().querySelector(".rd-history__now")).toBeNull();
    });

    it("says the history could not be read, offers Try again and keeps the other tabs (364:G10, 364:G11)", async () => {
        const failures: GitHubResult[] = [
            { ok: false, kind: "network" },
            { ok: true, status: 200, body: {} },
            { ok: true, status: 200, body: { updates: [{ day: "2026-12-18" }] } },
            { ok: true, status: 200, body: { updates: [update("2026-13-40")] } },
        ];
        let at: number = 0;
        answers[4] = () => failures[at]!;
        await openHistory();
        for (; at < failures.length; at++) {
            if (at > 0) {
                await click(retry()!);
            }
            expect(panel().querySelector('[role="alert"]')!.textContent).toContain("could not be loaded");
            expect(text()).not.toContain("No updates yet");
            expect(text()).not.toContain("No update");
            expect(panel().querySelector(".rd-history__day, .rd-history__now")).toBeNull();
        }
        await click(tab("Overview"));
        expect(root.querySelector("#rd-issue-panel-overview")!.textContent).toContain("Body");
        await click(tab("History"));
        answers[4] = () => found([update("2026-12-18")]);
        const before: number = requests.length;
        await click(retry()!);
        expect(requests.slice(before)).toHaveLength(1);
        expect(text()).toContain("words of 2026-12-18");
    });

    it("gives a history that is too long its own message (364:G10)", async () => {
        answers[4] = () => ({ ok: false, kind: "other", reason: "history-too-long" });
        await openHistory();
        expect(panel().querySelector('[role="alert"]')!.textContent).toContain("too long");
        expect(retry()).toBeDefined();
    });

    it("says No updates yet only after a read found none (364:G11)", async () => {
        let release!: (r: GitHubResult) => void;
        answers[4] = () => new Promise<GitHubResult>((r) => (release = r));
        await openHistory();
        expect(text()).toContain("Loading");
        expect(text()).not.toContain("No updates yet");
        await act(async () => release(found([])));
        await settle();
        expect(text()).toContain("No updates yet");
    });

    it("never shows an answer for an earlier issue, person or attempt (364:G12)", async () => {
        const waiting: ((r: GitHubResult) => void)[] = [];
        const hold = (): Promise<GitHubResult> => new Promise<GitHubResult>((r) => waiting.push(r));
        answers[4] = hold;
        answers[5] = hold;
        const answer = async (at: number, words: string): Promise<void> => {
            await act(async () => waiting[at]!(found([update("2026-12-18", { words })])));
            await settle();
        };
        await openHistory(4);
        await openHistory(5);
        await answer(0, "of issue four");
        expect(text()).not.toContain("of issue four");
        await mount("bob");
        await settle();
        expect(waiting).toHaveLength(3);
        await answer(1, "read by ada");
        expect(text()).not.toContain("read by ada");
        await answer(2, "read by bob");
        expect(text()).toContain("read by bob");
        await mount("cy");
        expect(text()).not.toContain("read by bob");
    });

    it("keeps the tab and its content across column and overlay with no new request (364:G13)", async () => {
        answers[4] = () => found([update("2026-12-18")]);
        await openHistory();
        for (const column of [true, false, true]) {
            await act(async () => setColumn(column));
            await settle();
            expect(root.querySelector(".rd-issue-sheet")!.classList.contains("rd-issue-sheet--column")).toBe(column);
            expect(selected()).toBe("History");
            expect(text()).toContain("words of 2026-12-18");
        }
        expect(reads()).toHaveLength(1);
    });

    it("selects Overview after a move to another issue, and reads fresh next time (364:G35, 364:G9)", async () => {
        await openHistory(4);
        await open(5);
        expect(selected()).toBe("Overview");
        expect(reads()).toHaveLength(1);
        await click(tab("History"));
        expect(reads()).toHaveLength(2);
        await click(root.querySelector('[aria-label="Close issue"]')!);
        await openHistory(5);
        expect(reads()).toHaveLength(3);
    });

    it("keeps words and next steps out of browser storage (364:G6)", async () => {
        const log = vi.spyOn(console, "log");
        answers[4] = () => found([update("2026-12-18", { words: "SECRET", nextStep: "SECRET-STEP", eta: TODAY })]);
        await openHistory();
        expect(JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + JSON.stringify(log.mock.calls)).not.toContain("SECRET");
        log.mockRestore();
    });

    it("only reads: no write to GitHub and no write to the backend (364:G36)", async () => {
        answers[4] = () => found([update("2026-12-18")]);
        await openHistory();
        expect(panel().querySelectorAll("button, input, textarea")).toHaveLength(0);
        for (const r of requests) {
            if (r.to === "backend") {
                expect(r.path).toBe("/updates/history");
            } else if (r.method === "POST") {
                expect((r.body as { query: string }).query.trimStart().startsWith("query")).toBe(true);
            }
        }
    });
});
