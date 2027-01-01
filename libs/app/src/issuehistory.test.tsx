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
import { IssueSheetProvider, useIssueLayout, useIssueSheet, type IssueSprintData } from "./issuesheet.tsx";
import type { HistoryUpdate } from "./history.ts";
import { NOT_A_MEMBER } from "./notmember.ts";

const TODAY: string = "2026-12-20";

function update(day: string, extra: Partial<HistoryUpdate> = {}): HistoryUpdate {
    return { day, engineer: 1, login: "ada", words: `words of ${day}`, nextStep: "", eta: "", blocked: false, noChange: false, ...extra };
}

let requests: GitHubRequest[];
let answers: Record<number, () => GitHubResult | Promise<GitHubResult>>;
let states: Record<number, string>;
let root: HTMLElement;
let closed: Record<number, string>;
let kinds: Record<number, string>;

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
            return { ok: true, status: 200, body: { node_id: `I_${n}`, number: n, title: `Issue ${n}`, state: states[n] ?? "open", body_html: "<p>Body</p>", closed_at: closed[n] ?? null, type: kinds[n] ? { name: kinds[n] } : null, sub_issues_summary: { total: 0 } } };
        }
        return { ok: false, kind: "other" };
    },
};

// Opens issues, and places the sheet as a column when asked, as the Grooming page does.
let openIssue: (num: number) => void;
let setColumn: (on: boolean) => void;
let giveSprints: (data: IssueSprintData | null) => void;
function Page(): VNode {
    const sheet = useIssueSheet()!;
    const layout = useIssueLayout()!;
    const [column, set] = useState<boolean>(false);
    setColumn = set;
    giveSprints = layout.sprintData;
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
    closed = {};
    kinds = {};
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
        expect($$('[role="tab"]').map((t) => t.textContent!.replace(/\s*\d+$/, ""))).toEqual(["Overview", "Sub-issues", "Planning", "History", "Comments"]);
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

    it("tells a person who is not a member what to ask for, with no Try again, and keeps the other tabs (393:G12, 393:G14)", async () => {
        answers[4] = () => ({ ok: false, kind: "permission", reason: "not-a-member" });
        await openHistory();
        expect(text()).toBe(NOT_A_MEMBER);
        expect(NOT_A_MEMBER).toContain("Only members can see updates on a public repository.");
        expect(NOT_A_MEMBER).toContain("Ask for the triage role");
        expect(NOT_A_MEMBER).toContain("on a personal repository, to be added as a collaborator");
        expect(panel().querySelector("button, [role=\"alert\"]")).toBeNull();
        await click(tab("Overview"));
        expect(root.querySelector("#rd-issue-panel-overview")!.textContent).toContain("Body");
        await click(tab("Planning"));
        expect(selected()).toContain("Planning");
    });

    it("shows the failure and Try again, never the explanation, for every other failure (393:G13)", async () => {
        const failures: GitHubResult[] = [
            ...(["network", "rate-limit", "permission", "sign-in-needed", "other"] as const).map((kind): GitHubResult => ({ ok: false, kind })),
            { ok: false, kind: "other", reason: "history-too-long" },
            { ok: true, status: 200, body: {} },
        ];
        let at: number = 0;
        answers[4] = () => failures[at]!;
        await openHistory();
        for (; at < failures.length; at++) {
            if (at > 0) {
                await click(retry()!);
            }
            expect(panel().querySelector("[role=\"alert\"]")!.textContent, `failure ${at}`).toMatch(/could not be loaded|too long/);
            expect(text()).not.toContain("members");
            expect(retry()).toBeDefined();
        }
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

// The sprint data a page reports, with issue 4 placed in `band`, or not yet placed. A sync source
// makes the sheet read the placement, which this gateway never answers with a sprint.
function sprints(band: string | null | undefined, source: boolean = false): IssueSprintData {
    const of = (id: string, start: string, end: string) => ({ id, field: "F", iteration: id, name: id, start, end, synced: true });
    return {
        issues: [],
        assigned: new Map(band === undefined ? [] : [["I_4", band]]),
        sync: {
            ok: true,
            source: source ? { project: "P", field: "F" } : null,
            backlogProject: null,
            sprints: [of("past", "2026-11-30", "2026-12-11"), of("now", "2026-12-14", "2026-12-25")],
            milestones: [],
            goals: {},
            mayEdit: false,
            ownerUser: false,
            onRaiden: false,
            assignments: new Map(),
        } as unknown as IssueSprintData["sync"],
        mayEdit: false,
        onMoved: () => undefined,
    };
}

describe("the days with no update in the History tab (story #396)", () => {
    const days = (): string[] => $$("#rd-issue-panel-history .rd-history__day").map((d) => `${d.querySelector("h3")!.textContent}: ${d.querySelector(".rd-history__note")?.textContent ?? d.querySelectorAll(".rd-history__entry").length}`);
    const openPlaced = async (data: IssueSprintData | null): Promise<void> => {
        await act(async () => giveSprints(data));
        await openHistory();
    };

    it("lists each silent weekday of the current sprint in its place (364:G16, 364:G19)", async () => {
        answers[4] = () => found([update("2026-12-16"), update("2026-12-19")]);
        await openPlaced(sprints("now"));
        expect(days()).toEqual(["Sat, Dec 19: 1", "Fri, Dec 18: No update", "Thu, Dec 17: No update", "Wed, Dec 16: 1", "Tue, Dec 15: No update", "Mon, Dec 14: No update"]);
    });

    it("shows the sprint's silent days under No updates yet (364:G11, 364:G16)", async () => {
        await openPlaced(sprints("now"));
        expect(text()).toContain("No updates yet");
        expect(days()).toHaveLength(5);
        expect(days().every((d) => d.endsWith(": No update"))).toBe(true);
    });

    it("says No change for a day of only no-change updates and still lists them (364:G17)", async () => {
        answers[4] = () => found([update("2026-12-17", { noChange: true }), update("2026-12-17", { noChange: true, engineer: 2, login: "bob" }), update("2026-12-16", { noChange: true }), update("2026-12-16", { engineer: 2, login: "bob" })]);
        await openPlaced(sprints("past"));
        expect(days()).toEqual(["Thu, Dec 17: No change", "Wed, Dec 16: 2"]);
        expect($$("#rd-issue-panel-history .rd-history__entry")).toHaveLength(4);
    });

    it("stops the silent days at the day a closed issue closed, in the lead's time zone (364:G18)", async () => {
        states[4] = "closed";
        closed[4] = new Date("2026-12-16T23:30:00").toISOString();
        await openPlaced(sprints("now"));
        expect(days()).toEqual(["Wed, Dec 16: No update", "Tue, Dec 15: No update", "Mon, Dec 14: No update"]);
    });

    it("lists no silent day for an issue outside the current sprint (364:G19)", async () => {
        answers[4] = () => found([update("2026-12-10")]);
        for (const band of ["past", null]) {
            await openPlaced(sprints(band));
            expect(days()).toEqual(["Thu, Dec 10: 1"]);
            expect(text()).not.toContain("sprint");
            await click(root.querySelector('[aria-label="Close issue"]')!);
        }
    });

    it("says the sprint is loading or not known, and lists no silent day (364:G19)", async () => {
        answers[4] = () => found([update("2026-12-17")]);
        await openPlaced(null);
        expect(text()).toContain("The sprint is not known");
        expect(text()).not.toContain("No update");
        expect(days()).toEqual(["Thu, Dec 17: 1"]);
        const held: typeof gateway.request = gateway.request;
        gateway.request = (r: GitHubRequest) => (r.path === "/graphql" && (r.body as { query: string }).query.includes("nodes(ids") ? new Promise<GitHubResult>(() => undefined) : held(r));
        await act(async () => giveSprints(sprints(undefined, true)));
        await settle();
        gateway.request = held;
        expect(text()).toContain("The sprint is loading");
        expect(days()).toEqual(["Thu, Dec 17: 1"]);
    });
});

describe("the chart in the History tab (story #397)", () => {
    const chart = (): HTMLElement | null => panel().querySelector<HTMLElement>(".rd-history__chart");
    const plot = (): HTMLElement => panel().querySelector<HTMLElement>(".rd-history__plot")!;
    const reading = (): string => panel().querySelector('.rd-history__reading[role="status"]')!.textContent!;
    const openPlaced = async (data: IssueSprintData | null, num: number = 4): Promise<void> => {
        await act(async () => giveSprints(data));
        await openHistory(num);
    };
    const press = async (key: string): Promise<KeyboardEvent> => {
        const event: KeyboardEvent = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
        await act(async () => void plot().dispatchEvent(event));
        return event;
    };
    const two = (): GitHubResult =>
        found([
            update("2026-12-16", { nextStep: "Write  docs", eta: "2026-12-18" }),
            update("2026-12-15", { nextStep: "Write  docs", eta: "2026-12-17" }),
            update("2026-12-14", { engineer: 2, login: "bob", nextStep: "Review", eta: "2026-12-30" }),
        ]);

    it("shows the sprint's weekdays for an issue in the current sprint with a step (364:G23)", async () => {
        answers[4] = two;
        await openPlaced(sprints("now"));
        const labels: string[] = Array.from(chart()!.querySelectorAll(".rd-history__tick")).map((t) => t.textContent!);
        expect(labels).toEqual(["14", "15", "16", "17", "18", "21", "22", "23", "24", "25"]);
    });

    it("shows no chart for an epic, outside the current sprint, with the sprint unknown or with no step since it began (364:G23)", async () => {
        answers[4] = two;
        await openPlaced(null);
        expect(chart()).toBeNull();
        await click(root.querySelector('[aria-label="Close issue"]')!);
        await openPlaced(sprints("past"));
        expect(chart()).toBeNull();
        await click(root.querySelector('[aria-label="Close issue"]')!);
        kinds[4] = "Epic";
        await openPlaced(sprints("now"));
        expect(panel().querySelector(".rd-history__day")).not.toBeNull();
        expect(chart()).toBeNull();
        await click(root.querySelector('[aria-label="Close issue"]')!);
        kinds = {};
        answers[4] = () => found([update("2026-12-16")]);
        await openPlaced(sprints("now"));
        expect(chart()).toBeNull();
    });

    it("is one Tab stop, and the arrow keys name each engineer's step, share and ETA on every day (364:G30)", async () => {
        answers[4] = two;
        await openPlaced(sprints("now"));
        expect(chart()!.querySelectorAll("[tabindex]")).toHaveLength(1);
        expect(plot().getAttribute("tabindex")).toBe("0");
        expect(plot().getAttribute("aria-label")).toContain("Left and Right");
        // It starts on the last day with a point.
        expect(reading()).toContain("Fri, Dec 18");
        expect(reading()).toMatch(/ada: Write  docs, 67% remaining, ETA Dec 18/);
        expect(reading()).toMatch(/bob: Review, 100% remaining, ETA Dec 30/);
        expect((await press("ArrowRight")).defaultPrevented).toBe(true);
        expect(reading()).toContain("Mon, Dec 21");
        expect(reading()).toContain("Still to come");
        for (let i = 0; i < 20; i++) {
            await press("ArrowLeft");
        }
        expect(reading()).toContain("Mon, Dec 14");
        expect(reading()).not.toContain("ada");
        expect(reading()).toMatch(/bob: Review, 100% remaining, ETA Dec 30/);
    });

    it("names the day the pointer is over (364:G30)", async () => {
        answers[4] = two;
        await openPlaced(sprints("now"));
        const days: Element[] = Array.from(chart()!.querySelectorAll(".rd-history__hit"));
        expect(days).toHaveLength(10);
        await act(async () => void days[1]!.dispatchEvent(new MouseEvent("pointerenter")));
        expect(reading()).toContain("Tue, Dec 15");
        expect(reading()).toMatch(/ada: Write  docs, 100% remaining, ETA Dec 17/);
    });

    it("names a step that ended on the day beside the one that began (364:G30, 364:G25)", async () => {
        answers[4] = () => found([update("2026-12-16", { nextStep: "Ship", eta: "2026-12-18" }), update("2026-12-15", { nextStep: "Build", eta: "2026-12-16" })]);
        await openPlaced(sprints("now"));
        for (let i = 0; i < 2; i++) {
            await press("ArrowLeft");
        }
        expect(reading()).toMatch(/Build, 0% remaining, ETA Dec 16.*Ship, 100% remaining, ETA Dec 18/);
    });

    it("tells engineers apart by marker shape, name and colour (364:G31)", async () => {
        answers[4] = two;
        await openPlaced(sprints("now"));
        const keys: Element[] = Array.from(chart()!.querySelectorAll(".rd-history__legend li"));
        expect(keys.map((k) => k.textContent)).toEqual(["ada", "bob"]);
        const marks = keys.map((k) => k.querySelector(".rd-history__marker")!);
        expect(new Set(marks.map((m) => m.getAttribute("data-shape"))).size).toBe(2);
        expect(new Set(marks.map((m) => m.getAttribute("data-series"))).size).toBe(2);
        expect(chart()!.querySelectorAll("polyline.rd-history__line")).toHaveLength(2);
    });

    it("draws a dashed line to the current ETA and a fainter one to an earlier one (364:G29)", async () => {
        answers[4] = () => found([update("2026-12-18", { nextStep: "Ship", eta: "2026-12-24" }), update("2026-12-17", { nextStep: "Ship", eta: "2026-12-22" })]);
        await openPlaced(sprints("now"));
        expect(chart()!.querySelectorAll(".rd-history__eta:not(.rd-history__eta--earlier)")).toHaveLength(1);
        expect(chart()!.querySelectorAll(".rd-history__eta--earlier")).toHaveLength(1);
        const css: string = readFileSync(fileURLToPath(new NodeURL("../../design-system/components.css", import.meta.url)), "utf8");
        expect(css).toMatch(/\.rd-history__eta \{[^}]*stroke-dasharray/);
        expect(css).toMatch(/\.rd-history__eta--earlier \{[^}]*opacity/);
    });
});
