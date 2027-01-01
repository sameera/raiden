// @vitest-environment jsdom
// Story #440 (epic #438): comments already read show again at once, for one person only.
import { render, type VNode } from "preact";
import { useEffect, useState } from "preact/hooks";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { GatewayContext, type GitHubGateway } from "./gateway.ts";
import { HISTORY_PATH } from "./history.ts";
import { IssueSheetProvider, useIssueLayout, useIssueSheet } from "./issuesheet.tsx";
import { createSignInController, useSignIn, watchPerson, type SignInController, type SignInState } from "./signin.ts";

const node = (n: number): Record<string, unknown> => ({ id: `C_${n}`, author: { login: `user${n}` }, createdAt: "2026-12-14T12:00:00Z", bodyHTML: `<p>comment ${n}</p>`, isMinimized: false, minimizedReason: null });

const pageOf = (numbers: number[], total: number = numbers.length, cursor: string | null = null, viewer: string = "U_ada"): GitHubResult => ({
    ok: true,
    status: 200,
    body: { data: { viewer: { id: viewer }, node: { comments: { totalCount: total, pageInfo: { hasNextPage: cursor !== null, endCursor: cursor }, nodes: numbers.map(node) } } } },
});

const NETWORK: GitHubResult = { ok: false, kind: "network" };

let requests: GitHubRequest[];
// The answers to the comments requests, in the order sent. A held request waits for `release`.
let answers: (GitHubResult | "hold")[];
let held: ((result: GitHubResult) => void)[];
// While true, issue reads wait for `releaseIssue`.
let holdIssue: boolean;
let heldIssues: (() => void)[];
// The sign-in checks, in the order they run.
let statuses: (string | null | "hold" | "fail")[];
let heldStatuses: ((login: string | null) => void)[];
let signedIn: string | null;
let controller: SignInController;
let root: HTMLElement;

const issueBody = (n: number): unknown => ({ node_id: `I_${n}`, number: n, title: `Issue ${n}`, state: "open", body_html: `<p>Body read ${requests.length}</p>`, comments: 5, sub_issues_summary: { total: 0 } });

const gateway: GitHubGateway = {
    async request(request: GitHubRequest): Promise<GitHubResult> {
        requests.push(request);
        const query: string = (request.body as { query?: string } | undefined)?.query ?? "";
        if (query.startsWith("query IssueComments")) {
            const next: GitHubResult | "hold" = answers.shift() ?? pageOf([]);
            return next === "hold" ? new Promise((resolve) => held.push(resolve)) : next;
        }
        const issue: RegExpMatchArray | null = request.path.match(/\/issues\/(\d+)$/);
        if (issue) {
            const result: GitHubResult = { ok: true, status: 200, body: issueBody(Number(issue[1])) };
            return holdIssue ? new Promise((resolve) => heldIssues.push(() => resolve(result))) : result;
        }
        return { ok: false, kind: "other" };
    },
};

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

// Wired as the shell wires it: the provider is there only while someone is signed in.
function Signed(): VNode {
    const auth: SignInState = useSignIn(controller)!;
    if (!auth.login) {
        return <p>Sign in to Raiden</p>;
    }
    return (
        <IssueSheetProvider person={auth.login} watchPerson={() => watchPerson(controller)} recheckPerson={controller.recheck}>
            <Page />
        </IssueSheetProvider>
    );
}

const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
async function settle(): Promise<void> {
    for (let i = 0; i < 6; i++) {
        await flush();
    }
}
async function run(step: () => void): Promise<void> {
    await act(async () => step());
    await settle();
}
const open = (num: number): Promise<void> => run(() => openIssue(num));
const $$ = <T extends Element>(sel: string): T[] => Array.from(root.querySelectorAll<T>(sel));
const tab = (name: string): HTMLButtonElement => $$<HTMLButtonElement>('[role="tab"]').find((t) => t.textContent!.startsWith(name))!;
const selected = (): string => $$('[role="tab"][aria-selected="true"]')[0]!.textContent!;
const click = (el: Element): Promise<void> => run(() => (el as HTMLElement).click());
const release = (result: GitHubResult): Promise<void> => run(() => held.shift()!(result));
const releaseStatus = (login: string | null): Promise<void> => run(() => heldStatuses.shift()!(login));
// A sign-in check that finds `login`.
async function check(login: string | null): Promise<void> {
    signedIn = login;
    await run(() => controller.check());
}
const sheet = (): HTMLElement => root.querySelector<HTMLElement>(".rd-issue-sheet")!;
const items = (): HTMLElement[] => $$<HTMLElement>("#rd-issue-panel-comments .rd-comments__item");
const authors = (): string[] => items().map((i) => i.querySelector(".rd-comments__who")!.textContent!);
const button = (name: string): HTMLButtonElement | undefined => $$<HTMLButtonElement>("#rd-issue-panel-comments button").find((b) => b.textContent === name);
const reads = (): { id: string; after: string | null }[] =>
    requests.filter((r) => (r.body as { query?: string } | undefined)?.query?.startsWith("query IssueComments")).map((r) => (r.body as { variables: { id: string; after: string | null } }).variables);
const issueReads = (): number => requests.filter((r) => /\/issues\/\d+$/.test(r.path)).length;
const historyReads = (): number => requests.filter((r) => r.path === HISTORY_PATH).length;
const close = (): Promise<void> => click(root.querySelector('[aria-label="Close issue"]')!);
async function openComments(num: number = 4): Promise<void> {
    await open(num);
    await click(tab("Comments"));
}

beforeEach(async () => {
    requests = [];
    answers = [];
    held = [];
    holdIssue = false;
    heldIssues = [];
    statuses = [];
    heldStatuses = [];
    signedIn = "ada";
    controller = createSignInController({
        status: () => {
            const next = statuses.shift();
            if (next === "hold") {
                return new Promise((resolve) => heldStatuses.push(resolve));
            }
            if (next === "fail") {
                return Promise.reject(new Error("down"));
            }
            return Promise.resolve(next === undefined ? signedIn : next);
        },
        signIn: async () => ({ login: signedIn! }),
        signOut: async () => undefined,
    });
    root = document.createElement("div");
    document.body.appendChild(root);
    await run(() => render(<GatewayContext.Provider value={gateway}><Signed /></GatewayContext.Provider>, root));
});
afterEach(() => {
    render(null, root);
    root.remove();
    localStorage.clear();
    sessionStorage.clear();
});

describe("kept comments (story #440)", () => {
    it("shows a kept issue's comments with no request, also after the sheet was closed (438:G27, 438:G19)", async () => {
        answers = [pageOf([1, 2])];
        await openComments(4);
        await open(5);
        await openComments(4);
        expect(authors()).toEqual(["user1", "user2"]);
        await close();
        await openComments(4);
        expect(authors()).toEqual(["user1", "user2"]);
        expect(reads().filter((r) => r.id === "I_4")).toHaveLength(1);
    });

    it("counts a kept list by the new issue read, not by the earlier read (438:G27)", async () => {
        answers = [pageOf([1, 2])];
        await openComments(4);
        expect(tab("Comments").textContent).toBe("Comments2");
        await openComments(4);
        expect(tab("Comments").textContent).toBe("Comments5");
    });

    it("keeps an empty thread too (438:G27)", async () => {
        await openComments(4);
        await openComments(4);
        expect(sheet().textContent).toContain("No comments yet");
        expect(reads()).toHaveLength(1);
    });

    it("drops the issue whose comments were read first, though it was opened again since (438:G28)", async () => {
        for (let n = 1; n <= 10; n++) {
            answers = [pageOf([n])];
            await openComments(n);
        }
        await openComments(1);
        expect(reads()).toHaveLength(10);
        await openComments(11);
        await openComments(2);
        expect(reads()).toHaveLength(11);
        await openComments(1);
        expect(reads()).toHaveLength(12);
    });

    it("keeps no failed, partial or abandoned read (438:G29)", async () => {
        answers = [NETWORK];
        await openComments(4);
        answers = [pageOf([1], 2, "m1"), NETWORK];
        await openComments(4);
        answers = [pageOf([1], 2, "m1"), "hold"];
        await openComments(4);
        await open(5);
        await release(pageOf([2], 2));
        answers = [pageOf([9])];
        await openComments(4);
        expect(authors()).toEqual(["user9"]);
        expect(reads().map((r) => r.after)).toEqual([null, null, "m1", null, "m1", null]);
    });

    it("keeps a read once Try again completes it (438:G30)", async () => {
        answers = [pageOf([1], 2, "m1"), NETWORK, pageOf([2], 2)];
        await openComments(4);
        await click(button("Try again")!);
        await openComments(4);
        expect(authors()).toEqual(["user1", "user2"]);
        expect(reads()).toHaveLength(3);
    });

    it("continues a failed read when the tab is opened again, as Try again does (438:G14)", async () => {
        answers = [pageOf([1], 2, "m1"), NETWORK];
        await openComments(4);
        answers = [pageOf([2], 2)];
        await click(tab("Overview"));
        expect(reads()).toHaveLength(2);
        await click(tab("Comments"));
        expect(reads().map((r) => r.after)).toEqual([null, "m1", "m1"]);
        expect(authors()).toEqual(["user1", "user2"]);
    });

    it("does not count a change between column and overlay as opening the tab (438:G14)", async () => {
        answers = [NETWORK];
        await openComments(4);
        await run(() => setColumn(true));
        await run(() => setColumn(false));
        await click(tab("Comments"));
        expect(reads()).toHaveLength(1);
        expect(issueReads()).toBe(1);
    });

    it("writes comments to no storage, sends them nowhere but GitHub and logs none (438:G33)", async () => {
        const logs = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m));
        const stored = vi.spyOn(Storage.prototype, "setItem");
        answers = [pageOf([1, 2])];
        await openComments(4);
        await openComments(4);
        expect(stored).not.toHaveBeenCalled();
        for (const log of logs) {
            expect(log).not.toHaveBeenCalled();
        }
        expect(JSON.stringify(requests)).not.toContain("comment 1");
        expect(requests.every((r) => r.path === "/graphql" || r.path.startsWith("/repos/"))).toBe(true);
        vi.restoreAllMocks();
    });

    it("shows nothing kept after a sign-out and a new sign-in (438:G31)", async () => {
        answers = [pageOf([1])];
        await openComments(4);
        await check(null);
        expect(root.textContent).toBe("Sign in to Raiden");
        await check("ada");
        answers = ["hold"];
        await openComments(4);
        expect(items()).toEqual([]);
        expect(reads()).toHaveLength(2);
    });

    it("empties the kept list when the person changes, also when the first one returns (438:G31)", async () => {
        answers = [pageOf([1])];
        await openComments(4);
        await open(5);
        answers = [pageOf([2], 1, null, "U_bob")];
        await check("bob");
        await openComments(4);
        expect(authors()).toEqual(["user2"]);
        answers = [pageOf([3])];
        await check("ada");
        expect(authors()).toEqual(["user3"]);
        expect(reads()).toHaveLength(3);
    });

    it("requests and shows no comments after a change of person until the new issue read succeeded (438:G32, 438:G47)", async () => {
        answers = [pageOf([1])];
        await openComments(4);
        holdIssue = true;
        answers = [pageOf([2], 1, null, "U_bob")];
        await check("bob");
        expect(items()).toEqual([]);
        expect($$('[role="tab"]')).toEqual([]);
        expect(sheet().textContent).toContain("Loading the issue");
        expect(sheet().textContent).not.toContain("Body read");
        expect(reads()).toHaveLength(1);
        await run(() => heldIssues.shift()!());
        expect(selected()).toMatch(/^Comments/);
        expect(authors()).toEqual(["user2"]);
        expect(issueReads()).toBe(2);
        expect(reads()).toHaveLength(2);
    });

    it("treats an answer for another person than the kept comments' as a change of person (438:G46, 438:G31)", async () => {
        answers = [pageOf([1])];
        await openComments(4);
        statuses = ["hold"];
        answers = [pageOf([2], 1, null, "U_bob")];
        await openComments(5);
        expect(sheet().textContent).not.toContain("comment 2");
        expect(sheet().textContent).toContain("Loading the issue");
        answers = [pageOf([3], 1, null, "U_bob"), pageOf([4], 1, null, "U_bob")];
        await releaseStatus("bob");
        expect(authors()).toEqual(["user3"]);
        await openComments(4);
        expect(authors()).toEqual(["user4"]);
    });

    it("reads the issue again once when an answer shows the change while a check is already running (438:G47)", async () => {
        statuses = ["hold", "hold"];
        answers = [pageOf([1], 2, "m1"), "hold"];
        await openComments(4);
        await run(() => controller.check());
        const sent: number = requests.length;
        await release(pageOf([2], 2, null, "U_bob"));
        expect($$('[role="tab"]')).toEqual([]);
        expect(sheet().textContent).toContain("Loading the issue");
        expect(sheet().textContent).toContain("Issue 4");
        // The page moves the sheet while it waits.
        await run(() => setColumn(true));
        await releaseStatus("bob");
        expect(requests.length).toBe(sent);
        answers = [pageOf([7], 1, null, "U_bob")];
        await releaseStatus("bob");
        await run(() => setColumn(false));
        expect(issueReads()).toBe(2);
        expect(reads()).toHaveLength(3);
        expect(selected()).toMatch(/^Comments/);
        expect(authors()).toEqual(["user7"]);
    });

    it("starts the issue again also when the check finds the same name (438:G47)", async () => {
        statuses = ["hold"];
        answers = [pageOf([1], 2, "m1"), pageOf([2], 2, null, "U_bob"), pageOf([8], 1, null, "U_bob")];
        await openComments(4);
        expect(issueReads()).toBe(1);
        await releaseStatus("ada");
        expect(issueReads()).toBe(2);
        expect(authors()).toEqual(["user8"]);
    });

    it("reads the history once, and no comments, when History is selected as an answer shows the change (438:G47)", async () => {
        statuses = ["hold"];
        answers = [pageOf([1], 2, "m1"), "hold"];
        await openComments(4);
        await click(tab("History"));
        expect(historyReads()).toBe(1);
        await release(pageOf([2], 2, null, "U_bob"));
        expect(historyReads()).toBe(1);
        await releaseStatus("bob");
        expect(issueReads()).toBe(2);
        expect(reads()).toHaveLength(2);
        expect(selected()).toMatch(/^History/);
        expect(historyReads()).toBe(2);
    });

    it("reads nothing for a waiting issue once another is opened (438:G47)", async () => {
        statuses = ["hold"];
        answers = [pageOf([1], 2, "m1"), pageOf([2], 2, null, "U_bob")];
        await openComments(4);
        await open(5);
        expect(issueReads()).toBe(2);
        expect($$('[role="tab"]')).toHaveLength(5);
    });

    it.each([["fails", "fail" as const], ["finds nobody", null]])("shows the sign-in screen when the check %s (438:G31)", async (_name, result) => {
        statuses = [result];
        answers = [pageOf([1], 2, "m1"), pageOf([2], 2, null, "U_bob")];
        await openComments(4);
        expect(root.textContent).toBe("Sign in to Raiden");
    });
});
