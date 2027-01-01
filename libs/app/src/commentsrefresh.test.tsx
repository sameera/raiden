// @vitest-environment jsdom
// Story #441 (epic #438): the lead refreshes the comments, and an image that cannot be loaded says so.
import { render, type VNode } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { GatewayContext, type GitHubGateway } from "./gateway.ts";
import { IssueSheetProvider, useIssueSheet } from "./issuesheet.tsx";

const node = (n: number, bodyHTML: string = `<p>comment ${n}</p>`, extra: Record<string, unknown> = {}): Record<string, unknown> => ({ id: `C_${n}`, author: { login: `user${n}` }, createdAt: "2026-12-14T12:00:00Z", bodyHTML, isMinimized: false, minimizedReason: null, ...extra });

const pageOf = (nodes: Record<string, unknown>[], total: number = nodes.length, cursor: string | null = null, viewer: string = "U_ada"): GitHubResult => ({
    ok: true,
    status: 200,
    body: { data: { viewer: { id: viewer }, node: { comments: { totalCount: total, pageInfo: { hasNextPage: cursor !== null, endCursor: cursor }, nodes } } } },
});
const of = (...numbers: number[]): Record<string, unknown>[] => numbers.map((n) => node(n));

const NETWORK: GitHubResult = { ok: false, kind: "network" };

let requests: GitHubRequest[];
// The answers to the comments requests, in the order sent. A held request waits for `release`.
let answers: (GitHubResult | "hold")[];
let held: ((result: GitHubResult) => void)[];
let root: HTMLElement;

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
            const n: number = Number(issue[1]);
            return { ok: true, status: 200, body: { node_id: `I_${n}`, number: n, title: `Issue ${n}`, state: "open", body_html: "<p>Body</p>", comments: 5, sub_issues_summary: { total: 0 } } };
        }
        return { ok: false, kind: "other" };
    },
};

let openIssue: (num: number) => void;
function Page(): VNode {
    const sheet = useIssueSheet()!;
    openIssue = (num: number) => sheet.open({ repo: "acme/widgets", num, title: `Issue ${num}`, href: "x" }, document.body);
    return <div />;
}

const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
async function run(step: () => void): Promise<void> {
    await act(async () => step());
    for (let i = 0; i < 6; i++) {
        await flush();
    }
}
const open = (num: number): Promise<void> => run(() => openIssue(num));
const $$ = <T extends Element>(sel: string): T[] => Array.from(root.querySelectorAll<T>(sel));
const tab = (name: string): HTMLButtonElement => $$<HTMLButtonElement>('[role="tab"]').find((t) => t.textContent!.startsWith(name))!;
const click = (el: Element): Promise<void> => run(() => (el as HTMLElement).click());
const release = (result: GitHubResult): Promise<void> => run(() => held.shift()!(result));
const panel = (): HTMLElement => root.querySelector<HTMLElement>("#rd-issue-panel-comments")!;
const text = (): string => panel().textContent!;
const items = (): HTMLElement[] => $$<HTMLElement>("#rd-issue-panel-comments .rd-comments__item");
const authors = (): string[] => items().map((i) => i.querySelector(".rd-comments__who")!.textContent!);
const button = (name: string): HTMLButtonElement | undefined => $$<HTMLButtonElement>("#rd-issue-panel-comments button").find((b) => b.textContent === name);
const refresh = (): Promise<void> => click(button("Refresh")!);
const reads = (): { id: string; after: string | null }[] =>
    requests.filter((r) => (r.body as { query?: string } | undefined)?.query?.startsWith("query IssueComments")).map((r) => (r.body as { variables: { id: string; after: string | null } }).variables);
const close = (): Promise<void> => click(root.querySelector('[aria-label="Close issue"]')!);
async function openComments(num: number = 4): Promise<void> {
    await open(num);
    await click(tab("Comments"));
}

beforeEach(async () => {
    requests = [];
    answers = [];
    held = [];
    root = document.createElement("div");
    document.body.appendChild(root);
    await run(() =>
        render(
            <GatewayContext.Provider value={gateway}>
                <IssueSheetProvider person="ada">
                    <Page />
                </IssueSheetProvider>
            </GatewayContext.Provider>,
            root,
        ),
    );
});
afterEach(() => {
    render(null, root);
    root.remove();
});

describe("refreshing the comments (story #441)", () => {
    it("is offered on a complete list, also an empty one, and not while a list is not complete (438:G34)", async () => {
        answers = ["hold"];
        await openComments();
        expect(button("Refresh")).toBeUndefined();
        await release(pageOf(of(1), 2, "m1"));
        expect(button("Refresh")).toBeDefined();
    });

    it("is not offered on a partial or failed list, and is on an empty or kept one (438:G34)", async () => {
        answers = [pageOf(of(1), 2, "m1"), "hold"];
        await openComments();
        expect(button("Refresh")).toBeUndefined();
        await release(NETWORK);
        expect(button("Refresh")).toBeUndefined();
        answers = [pageOf([])];
        await openComments(5);
        expect(text()).toContain("No comments yet");
        expect(button("Refresh")).toBeDefined();
        await openComments(5);
        expect(reads()).toHaveLength(3);
        expect(button("Refresh")).toBeDefined();
    });

    it("keeps the earlier list unchanged until the whole new answer has arrived (438:G35)", async () => {
        answers = [pageOf(of(1, 2))];
        await openComments();
        const before: string = panel().querySelector(".rd-comments__list")!.innerHTML;
        answers = [pageOf(of(3), 2, "m1"), "hold"];
        await refresh();
        expect(panel().querySelector(".rd-comments__list")!.innerHTML).toBe(before);
        expect(text()).toContain("Refreshing the comments");
        expect(text()).not.toContain("not complete");
        expect(button("Refresh")!.getAttribute("aria-disabled")).toBe("true");
        await refresh();
        expect(reads()).toHaveLength(3);
        await release(pageOf(of(4), 2));
        expect(authors()).toEqual(["user3", "user4"]);
        expect(text()).not.toContain("Refreshing");
    });

    it("shows only the new answer after a successful refresh, and keeps it (438:G36)", async () => {
        answers = [pageOf([node(1, "<p>old words</p>"), node(2)])];
        await openComments();
        answers = [pageOf([node(1, "<p>new words</p>"), node(3)])];
        await refresh();
        expect(authors()).toEqual(["user1", "user3"]);
        expect(text()).toContain("new words");
        expect(text()).not.toContain("old words");
        expect(reads().map((r) => r.after)).toEqual([null, null]);
        await openComments();
        expect(authors()).toEqual(["user1", "user3"]);
        expect(reads()).toHaveLength(2);
    });

    it.each([
        ["first", [NETWORK]],
        ["second", [pageOf(of(8), 2, "m1"), NETWORK]],
    ])("keeps the earlier list and says why when the %s request of a refresh fails (438:G37)", async (_name, failing) => {
        answers = [pageOf(of(1, 2))];
        await openComments();
        answers = [...failing];
        await refresh();
        expect(authors()).toEqual(["user1", "user2"]);
        expect(text()).toContain("The refresh failed. The network request failed.");
        await openComments();
        expect(authors()).toEqual(["user1", "user2"]);
        expect(text()).not.toContain("The refresh failed");
        answers = [pageOf(of(9))];
        await refresh();
        expect(authors()).toEqual(["user9"]);
        expect(reads().at(-1)!.after).toBeNull();
    });

    it.each([
        ["succeeds", pageOf(of(99))],
        ["fails", NETWORK],
        ["is left early", "hold" as const],
    ])("drops no issue and keeps the order when a refresh %s (438:G38)", async (_name, result) => {
        for (let n = 1; n <= 10; n++) {
            answers = [pageOf(of(n))];
            await openComments(n);
        }
        await openComments(1);
        answers = [result];
        await refresh();
        for (let n = 2; n <= 10; n++) {
            await openComments(n);
        }
        await openComments(1);
        expect(reads()).toHaveLength(11);
        // Issue 1 is still the one read first, so an eleventh issue drops it.
        await openComments(11);
        await openComments(2);
        expect(reads()).toHaveLength(12);
        await openComments(1);
        expect(reads()).toHaveLength(13);
    });

    it("changes the tab's count only when a refresh succeeds, to the total it returned (438:G26)", async () => {
        answers = [pageOf(of(1, 2))];
        await openComments();
        expect(tab("Comments").textContent).toBe("Comments2");
        answers = ["hold"];
        await refresh();
        expect(tab("Comments").textContent).toBe("Comments2");
        await release(NETWORK);
        expect(tab("Comments").textContent).toBe("Comments2");
        answers = [pageOf(of(1, 2, 3))];
        await refresh();
        expect(tab("Comments").textContent).toBe("Comments3");
        // A kept list is counted by the new issue read until it is refreshed.
        await openComments();
        expect(tab("Comments").textContent).toBe("Comments5");
        answers = [NETWORK];
        await refresh();
        expect(tab("Comments").textContent).toBe("Comments5");
        answers = [pageOf(of(1))];
        await refresh();
        expect(tab("Comments").textContent).toBe("Comments1");
    });

    it("stops a refresh when the sheet is closed and keeps the earlier list (438:G38)", async () => {
        answers = [pageOf(of(1))];
        await openComments();
        answers = ["hold"];
        await refresh();
        await close();
        await release(pageOf(of(2), 2, "m1"));
        expect(reads()).toHaveLength(2);
        await openComments();
        expect(authors()).toEqual(["user1"]);
        expect(text()).not.toContain("Refreshing");
    });
});

const LOST: string = "This image could not be loaded. Refresh may bring it back.";
const UPLOAD: string = "https://private-user-images.githubusercontent.com/1/a.png?jwt=x";
const EMOJI: string = "https://github.githubassets.com/images/icons/emoji/shipit.png";
const images = (): HTMLImageElement[] => $$<HTMLImageElement>("#rd-issue-panel-comments img");
const fail = (img: Element): Promise<void> => run(() => img.dispatchEvent(new Event("error")));
// What the browser says when the page's rules refuse an address.
const refuse = (blockedURI: string, effectiveDirective: string = "img-src", disposition: string = "enforce"): Promise<void> =>
    run(() => {
        const event: Event = new Event("securitypolicyviolation");
        Object.defineProperties(event, { blockedURI: { value: blockedURI }, effectiveDirective: { value: effectiveDirective }, disposition: { value: disposition } });
        document.dispatchEvent(event);
    });

describe("images in comments that cannot be loaded (story #441)", () => {
    it("says so and names Refresh, with no request (438:G39)", async () => {
        answers = [pageOf([node(1, `<p>see <img src="${UPLOAD}" alt="shot"></p>`)])];
        await openComments();
        const sent: number = requests.length;
        await fail(images()[0]!);
        expect(images()).toEqual([]);
        expect(text()).toContain(`see ${LOST}`);
        expect(requests.length).toBe(sent);
    });

    it("brings the image back on Refresh, also when its address did not change (438:G39)", async () => {
        const answer: GitHubResult = pageOf([node(1, `<img src="${UPLOAD}" alt="shot">`)]);
        answers = [answer, answer];
        await openComments();
        await fail(images()[0]!);
        await refresh();
        expect(images()).toHaveLength(1);
        expect(text()).not.toContain(LOST);
    });

    it.each([
        ["before", true],
        ["after", false],
    ])("shows the alternative text of an address the page does not allow, refused %s the error (438:G48)", async (_name, first) => {
        answers = [pageOf([node(1, `<p><img src="${EMOJI}" alt=":shipit:"> and <img src="${UPLOAD}" alt="shot"></p>`)])];
        await openComments();
        const [emoji, upload] = images();
        const sent: number = requests.length;
        if (first) {
            await refuse(EMOJI);
        }
        await fail(emoji!);
        if (!first) {
            await refuse(EMOJI);
        }
        await fail(upload!);
        expect(images()).toEqual([]);
        expect(panel().querySelector(".rd-comments__body")!.textContent).toBe(`:shipit: and ${LOST}`);
        expect(requests.length).toBe(sent);
    });

    it('says "Image not shown" for a refused address with no alternative text (438:G48)', async () => {
        answers = [pageOf([node(1, `<img src="${EMOJI}">`), node(2, `<img src="${EMOJI}#x" alt="  ">`)])];
        await openComments();
        await refuse(EMOJI);
        expect(items().map((i) => i.querySelector(".rd-comments__body")!.textContent)).toEqual(["Image not shown", "Image not shown"]);
        expect(text()).not.toContain("may bring it back");
    });

    it("shows the alternative text of an image with no address Raiden can load (438:G48)", async () => {
        answers = [
            pageOf([
                node(1, '<p>see <a href="https://github.com/o/r"><img src="docs/a.png" alt="&lt;b&gt;diagram&lt;/b&gt;"></a></p>'),
                node(2, '<img alt="no address">'),
                node(3, '<img src="/a.png" alt="  ">'),
            ]),
        ];
        await openComments();
        expect(images()).toEqual([]);
        expect(panel().querySelector("b")).toBeNull();
        expect(items().map((i) => i.querySelector(".rd-comments__body")!.textContent)).toEqual(["see <b>diagram</b>", "no address", "Image not shown"]);
        expect(text()).not.toContain("may bring it back");
    });

    it("ignores a refusal of something else, or one that blocks nothing (438:G48, 438:G39)", async () => {
        answers = [pageOf([node(1, `<img src="${UPLOAD}" alt="shot">`)])];
        await openComments();
        await refuse(UPLOAD, "connect-src");
        await refuse(UPLOAD, "img-src", "report");
        expect(images()).toHaveLength(1);
        await fail(images()[0]!);
        expect(text()).toContain(LOST);
    });
});

describe("a refresh answered for another person (story #441)", () => {
    it("shows none of it and drops the earlier comments (438:G46)", async () => {
        answers = [pageOf(of(1))];
        await openComments();
        answers = [pageOf(of(2), 1, null, "U_bob"), "hold"];
        await refresh();
        expect(text()).not.toContain("comment 2");
        expect(text()).not.toContain("comment 1");
    });
});
