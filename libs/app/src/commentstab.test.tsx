// @vitest-environment jsdom
// Story #439 (epic #438): the Comments tab of the Issue View sheet.
import { render, type VNode } from "preact";
import { useEffect, useState } from "preact/hooks";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { GatewayContext, type GitHubGateway } from "./gateway.ts";
import { IssueSheetProvider, useIssueLayout, useIssueSheet } from "./issuesheet.tsx";
import { HOSTILE } from "./testing/hostile.ts";

interface Node {
    id: string;
    author: { login: string } | null;
    createdAt: string;
    bodyHTML: string;
    isMinimized: boolean;
    minimizedReason: string | null;
}

const node = (n: number, bodyHTML: string = `<p>comment ${n}</p>`, extra: Partial<Node> = {}): Node => ({ id: `C_${n}`, author: { login: `user${n}` }, createdAt: "2026-12-14T12:00:00Z", bodyHTML, isMinimized: false, minimizedReason: null, ...extra });

const pageOf = (nodes: Node[], total: number = nodes.length, cursor: string | null = null, viewer: string = "U_ada"): GitHubResult => ({
    ok: true,
    status: 200,
    body: { data: { viewer: { id: viewer }, node: { comments: { totalCount: total, pageInfo: { hasNextPage: cursor !== null, endCursor: cursor }, nodes } } } },
});

const NETWORK: GitHubResult = { ok: false, kind: "network" };

let requests: GitHubRequest[];
// The answers to the comments requests, in the order sent. A held request waits for `release`.
let answers: (GitHubResult | "hold")[];
let held: ((result: GitHubResult) => void)[];
let counts: Record<number, number | undefined>;
let samePerson: boolean;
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
            return { ok: true, status: 200, body: { node_id: `I_${n}`, number: n, title: `Issue ${n}`, state: "open", body_html: "<p>Body</p>", comments: counts[n], sub_issues_summary: { total: 0 } } };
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

const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
async function settle(): Promise<void> {
    for (let i = 0; i < 6; i++) {
        await flush();
    }
}
async function draw(person: string = "ada"): Promise<void> {
    await act(async () =>
        render(
            <GatewayContext.Provider value={gateway}>
                <IssueSheetProvider person={person} watchPerson={() => () => samePerson}>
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
const selected = (): string => $$('[role="tab"][aria-selected="true"]')[0]!.textContent!;
async function click(el: Element): Promise<void> {
    await act(async () => void (el as HTMLElement).click());
    await settle();
}
async function release(result: GitHubResult): Promise<void> {
    await act(async () => held.shift()!(result));
    await settle();
}
const panel = (): HTMLElement => root.querySelector<HTMLElement>("#rd-issue-panel-comments")!;
const text = (): string => panel().textContent!;
const items = (): HTMLElement[] => $$<HTMLElement>("#rd-issue-panel-comments .rd-comments__item");
const authors = (): string[] => items().map((i) => i.querySelector(".rd-comments__who")!.textContent!);
const notes = (): string[] => $$("#rd-issue-panel-comments .rd-comments__note").map((n) => n.textContent!);
const button = (name: string): HTMLButtonElement | undefined => $$<HTMLButtonElement>("#rd-issue-panel-comments button").find((b) => b.textContent === name);
const reads = (): { id: string; after: string | null }[] =>
    requests.filter((r) => (r.body as { query?: string } | undefined)?.query?.startsWith("query IssueComments")).map((r) => (r.body as { variables: { id: string; after: string | null } }).variables);
const openComments = async (num: number = 4): Promise<void> => {
    await open(num);
    await click(tab("Comments"));
};

beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-20T12:00:00"));
    requests = [];
    answers = [];
    held = [];
    counts = {};
    samePerson = true;
    root = document.createElement("div");
    document.body.appendChild(root);
    await draw();
});
afterEach(() => {
    render(null, root);
    root.remove();
    vi.useRealTimers();
});

describe("the Comments tab (story #439)", () => {
    it("is the fifth tab, after History, in the sheet the provider places and in one a page hosts (438:G1)", async () => {
        await open();
        const names = (): string[] => $$('[role="tab"]').map((t) => t.textContent!.replace(/\s*\d+$/, ""));
        expect(names()).toEqual(["Overview", "Sub-issues", "Planning", "History", "Comments"]);
        await act(async () => setColumn(true));
        await settle();
        expect(names()).toEqual(["Overview", "Sub-issues", "Planning", "History", "Comments"]);
    });

    it("shows every comment oldest first with author, date and formatted text (438:G3)", async () => {
        answers = [pageOf([node(1, "<p><strong>bold</strong></p>"), node(2, undefined, { createdAt: "2025-03-02T12:00:00Z" })])];
        await openComments();
        expect(authors()).toEqual(["user1", "user2"]);
        expect(items()[0]!.textContent).toContain("Dec 14");
        expect(items()[0]!.textContent).not.toContain("2026");
        expect(items()[1]!.textContent).toContain("Mar 2, 2025");
        expect(items()[0]!.querySelector("strong")!.textContent).toBe("bold");
        expect(notes()).toEqual([]);
    });

    it("requests no comments before the tab is opened (438:G17)", async () => {
        await open();
        for (const name of ["Sub-issues", "Planning", "History", "Overview"]) {
            await click(tab(name));
        }
        expect(reads()).toEqual([]);
        await click(tab("Comments"));
        expect(reads()).toEqual([{ id: "I_4", after: null }]);
    });

    it("says there are no comments only after a read found none (438:G15)", async () => {
        answers = ["hold"];
        await openComments();
        expect(text()).not.toContain("No comments yet");
        await release(NETWORK);
        expect(text()).not.toContain("No comments yet");
        answers = [pageOf([])];
        await click(button("Try again")!);
        expect(text()).toBe("No comments yet");
    });

    it("shows each answer as it arrives and says above and below that the list is not complete (438:G8, 438:G9, 438:G16)", async () => {
        answers = [pageOf([node(1), node(2)], 5, "m1"), "hold"];
        await openComments();
        expect(authors()).toEqual(["user1", "user2"]);
        expect(notes()).toHaveLength(2);
        for (const note of notes()) {
            expect(note).toContain("not complete");
            expect(note).toContain("2 of 5");
        }
        const list: Element = panel().querySelector(".rd-comments__list")!;
        expect(list.previousElementSibling!.textContent).toContain("not complete");
        expect(list.nextElementSibling!.textContent).toContain("not complete");
        await release(pageOf([node(3)], 3));
        expect(authors()).toEqual(["user1", "user2", "user3"]);
        expect(notes()).toEqual([]);
    });

    it("adds later comments below without closing an opened hidden comment (438:G10)", async () => {
        answers = [pageOf([node(1, "<p>secret</p>", { isMinimized: true, minimizedReason: "outdated" })], 2, "m1"), "hold"];
        await openComments();
        await click(button("Show comment")!);
        const first: HTMLElement = items()[0]!;
        await release(pageOf([node(2)], 2));
        expect(items()[0]).toBe(first);
        expect(items()[0]!.textContent).toContain("secret");
        expect(items()).toHaveLength(2);
    });

    it("keeps a hidden comment's text and images off the page until it is opened (438:G6)", async () => {
        answers = [pageOf([node(1, '<p>secret</p><img src="https://camo.githubusercontent.com/a" alt="shot">', { isMinimized: true, minimizedReason: "off-topic" }), node(2)])];
        await openComments();
        expect(authors()).toEqual(["user1", "user2"]);
        expect(items()[0]!.textContent).toContain("off-topic");
        expect(items()[0]!.textContent).toContain("Dec 14");
        expect(text()).not.toContain("secret");
        expect(panel().querySelector("img")).toBeNull();
        await click(button("Show comment")!);
        expect(items()[0]!.textContent).toContain("secret");
        expect(items()[0]!.querySelector("img")).not.toBeNull();
        await click(button("Hide comment")!);
        expect(text()).not.toContain("secret");
    });

    it("shows a deleted account's comment as ghost (438:G7)", async () => {
        answers = [pageOf([node(1, undefined, { author: null })])];
        await openComments();
        expect(authors()).toEqual(["ghost"]);
    });

    it("keeps the place of a comment with nothing left after cleaning and says it cannot be shown (438:G45)", async () => {
        answers = [pageOf([node(1, "<video src=x></video>  "), node(2, '<img src="https://camo.githubusercontent.com/a">'), node(3, "")])];
        await openComments();
        const cannot: boolean[] = items().map((i) => i.textContent!.includes("Raiden cannot show"));
        expect(cannot).toEqual([true, false, true]);
        expect(authors()).toEqual(["user1", "user2", "user3"]);
        expect(items()[0]!.textContent).toContain("Dec 14");
    });

    it("keeps shown comments when a later answer fails, says why at both ends and continues from the marker (438:G11, 438:G13, 438:G4, 438:G16)", async () => {
        answers = [pageOf([node(1), node(2)], 4, "m1"), NETWORK];
        await openComments();
        expect(authors()).toEqual(["user1", "user2"]);
        expect(notes()).toHaveLength(2);
        for (const note of notes()) {
            expect(note).toContain("rest are missing");
            expect(note).toContain("The network request failed.");
        }
        expect($$("#rd-issue-panel-comments button").filter((b) => b.textContent === "Try again").length).toBeGreaterThan(0);
        answers = [pageOf([node(2), node(3), node(4)], 4)];
        await click(button("Try again")!);
        expect(reads().map((r) => r.after)).toEqual([null, "m1", "m1"]);
        expect(authors()).toEqual(["user1", "user2", "user3", "user4"]);
        expect(notes()).toEqual([]);
    });

    it("shows no comment when the first answer fails, says why and tries again from the start (438:G12, 438:G13)", async () => {
        answers = [{ ok: false, kind: "rate-limit" }];
        await openComments();
        expect(items()).toEqual([]);
        expect(text()).toContain("rate limit");
        answers = [pageOf([node(1)])];
        await click(button("Try again")!);
        expect(reads().map((r) => r.after)).toEqual([null, null]);
        expect(authors()).toEqual(["user1"]);
    });

    it("leaves what the other reads returned when the comments read fails (438:G42)", async () => {
        answers = [NETWORK];
        await openComments();
        expect(root.querySelector("#rd-issue-panel-overview")!.textContent).toContain("Body");
        expect($$('[role="tab"]')).toHaveLength(5);
        expect(root.querySelector(".rd-issue-sheet__meta")).not.toBeNull();
    });

    it("runs one read at a time, which a change of tab or layout neither stops nor repeats (438:G18, 438:G43)", async () => {
        answers = ["hold"];
        await openComments();
        await click(tab("Overview"));
        await click(tab("Comments"));
        await act(async () => setColumn(true));
        await settle();
        expect(reads()).toHaveLength(1);
        expect(selected()).toMatch(/^Comments/);
        await release(pageOf([node(1)]));
        expect(authors()).toEqual(["user1"]);
        await act(async () => setColumn(false));
        await settle();
        expect(authors()).toEqual(["user1"]);
        expect(reads()).toHaveLength(1);
    });

    it.each([
        ["a move", async (): Promise<void> => open(5)],
        ["closing", async (): Promise<void> => click(root.querySelector('[aria-label="Close issue"]')!)],
        ["a fresh open", async (): Promise<void> => open(4)],
    ])("stops the read on %s, drops a late answer and starts the next one from the first comment (438:G19)", async (_name, leave) => {
        answers = [pageOf([node(1)], 3, "m1"), "hold"];
        await openComments();
        expect(reads()).toHaveLength(2);
        await leave();
        await release(pageOf([node(2)], 3, "m2"));
        expect(reads()).toHaveLength(2);
        answers = [pageOf([node(9)])];
        await openComments(4);
        expect(reads().slice(2)).toEqual([{ id: "I_4", after: null }]);
        expect(authors()).toEqual(["user9"]);
    });

    it("selects Overview after a move (438:G40)", async () => {
        await openComments();
        await open(5);
        expect(selected()).toBe("Overview");
    });

    it("sends no further request and shows nothing once the signed-in person changed (438:G31)", async () => {
        answers = [pageOf([node(1)], 3, "m1"), "hold"];
        await openComments();
        samePerson = false;
        await release(pageOf([node(2)], 3, "m2"));
        expect(reads()).toHaveLength(2);
        expect(text()).not.toContain("comment 2");
    });

    it("shows none of the earlier person's comments after the person changes, also when they return (438:G31)", async () => {
        answers = [pageOf([node(1)], 2, "m1"), "hold"];
        await openComments();
        answers = ["hold", "hold"];
        await draw("bob");
        expect(text()).not.toContain("comment 1");
        await draw("ada");
        await release(pageOf([node(2)], 2));
        expect(text()).not.toContain("comment 1");
        expect(text()).not.toContain("comment 2");
    });

    it("removes comments with the sheet at sign-out and asks for no more (438:G31)", async () => {
        answers = [pageOf([node(1)], 3, "m1"), "hold"];
        await openComments();
        await act(async () => render(null, root));
        await release(pageOf([node(2)], 3, "m2"));
        expect(reads()).toHaveLength(2);
        expect(root.textContent).toBe("");
    });

    it("drops the comments shown when an answer names a different person (438:G46)", async () => {
        answers = [pageOf([node(1)], 2, "m1"), pageOf([node(2)], 2, null, "U_bob")];
        await openComments();
        expect(items()).toEqual([]);
        expect(text()).not.toContain("comment 1");
        expect(text()).not.toContain("comment 2");
        expect(text()).toContain("signed-in person changed");
        answers = [pageOf([node(3)], 1, null, "U_bob")];
        await click(button("Try again")!);
        expect(reads().at(-1)).toEqual({ id: "I_4", after: null });
        expect(authors()).toEqual(["user3"]);
    });

    it("runs no script and keeps no handler, form, frame or style from a comment (438:G20)", async () => {
        answers = [pageOf(HOSTILE.map((html, n) => node(n, html)))];
        await openComments();
        expect(items()).toHaveLength(HOSTILE.length);
        const list: Element = panel().querySelector(".rd-comments__list")!;
        expect(list.querySelector("script, style, iframe, object, embed, form, svg, math, template, noscript, textarea, link, meta, base, select")).toBeNull();
        for (const el of Array.from(list.querySelectorAll("*"))) {
            expect(Array.from(el.attributes).filter((a) => /^on/i.test(a.name) || a.name === "style")).toEqual([]);
            for (const name of ["href", "src"]) {
                expect(el.getAttribute(name) ?? "https://ok.example").toMatch(/^(https?:\/\/|mailto:)/i);
            }
        }
    });

    it("opens every link of every comment in a new tab with no handle back (438:G21)", async () => {
        const targets: string[] = ['target="_self"', 'rel="opener"', 'target="_top"', ""];
        const hrefs: string[] = ["https://a.example", "http://b.example/x", "mailto:x@y.example", "#top", "javascript:x"];
        const bodies: string[] = targets.flatMap((t) => hrefs.map((h) => `<p><a href="${h}" ${t}>link</a></p>`));
        answers = [pageOf(bodies.map((html, n) => node(n, html)))];
        await openComments();
        const links: Element[] = $$("#rd-issue-panel-comments .rd-comments__list a");
        expect(links).toHaveLength(bodies.length);
        for (const a of links) {
            expect(a.getAttribute("target")).toBe("_blank");
            expect(a.getAttribute("rel")).toBe("noopener noreferrer");
        }
    });

    it("never lets one comment's markup change another comment, its author or its date, whatever it holds (438:G22)", async () => {
        const breakers: string[] = ["</div></li></ol><p>", "<div><table><tr><td>", "<!--", "<plaintext>", "<textarea>", "<b><a href='https://x.example'>", "<script>", "<details><summary>", "<style>", "\"'>"];
        const bodies: string[] = breakers.flatMap((first) => [first, "<p>untouched</p>"]);
        answers = [pageOf(bodies.map((html, n) => node(n, html)))];
        await openComments();
        expect(items()).toHaveLength(bodies.length);
        items().forEach((item, n) => {
            expect(item.querySelector(".rd-comments__who")!.textContent).toBe(`user${n}`);
            expect(item.querySelector(".rd-comments__meta")!.textContent).toBe(`user${n}Dec 14`);
            if (n % 2 === 1) {
                expect(item.querySelector(".rd-issue-sheet__body")!.innerHTML).toBe("<p>untouched</p>");
            }
        });
    });

    it("keeps every comment safe, apart and in its place over generated bodies (438:G20, 438:G21, 438:G22, 438:G45)", async () => {
        let seed: number = 439;
        const next = (n: number): number => {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            return Math.floor((seed / 0x100000000) * n);
        };
        const pieces: string[] = ["<div>", "</div>", "</li>", "</ol>", "<table>", "<!--", "-->", "<script>", "alert(1)", "<style>", "<form>", "<iframe>", "</p>", "text", " ", "<br>", "<b>", '<a href="https://x.example" target="_self">', '<a href="javascript:x">', '<img src="https://camo.githubusercontent.com/a" onerror="x">', "<img src=x>", '<p style="color:red" onclick="x">', "<textarea>", "<svg>", "<details open ontoggle=x>", "<video>"];
        const bodies: string[] = Array.from({ length: 200 }, (_, n) => (n % 2 === 1 ? "<p>untouched</p>" : Array.from({ length: next(8) }, () => pieces[next(pieces.length)]!).join("")));
        answers = [pageOf(bodies.map((html, n) => node(n, html)))];
        await openComments();
        expect(items()).toHaveLength(bodies.length);
        items().forEach((item, n) => {
            expect(item.querySelector(".rd-comments__meta")!.textContent, bodies[n]).toBe(`user${n}Dec 14`);
            expect(item.querySelector("script, style, iframe, form, svg, textarea, video"), bodies[n]).toBeNull();
            for (const el of Array.from(item.querySelectorAll("*"))) {
                expect(Array.from(el.attributes).filter((a) => /^on/i.test(a.name) || a.name === "style"), bodies[n]).toEqual([]);
            }
            for (const a of Array.from(item.querySelectorAll("a"))) {
                expect([a.getAttribute("target"), a.getAttribute("rel")], bodies[n]).toEqual(["_blank", "noopener noreferrer"]);
                expect(a.getAttribute("href") ?? "https://ok.example", bodies[n]).toMatch(/^https?:/);
            }
            const body: Element | null = item.querySelector(".rd-comments__body");
            if (n % 2 === 1) {
                expect(body!.innerHTML).toBe("<p>untouched</p>");
            } else {
                // A body is shown only when it has something to show; otherwise the comment says so.
                const shows: boolean = body !== null && (body.textContent!.trim() !== "" || body.querySelector("img") !== null);
                expect(shows, bodies[n]).toBe(!item.textContent!.includes("Raiden cannot show"));
            }
        });
    });

    it("shows author names and hidden reasons as plain text (438:G23)", async () => {
        answers = [pageOf([node(1, undefined, { author: { login: "<img src=x>" }, isMinimized: true, minimizedReason: "<b>spam</b>" })])];
        await openComments();
        expect(panel().querySelector("img, b")).toBeNull();
        expect(text()).toContain("<img src=x>");
        expect(text()).toContain("<b>spam</b>");
    });

    it("shows GitHub's number before the tab is opened, 0 for none and no number when none is given (438:G24)", async () => {
        counts = { 4: 7, 5: 0 };
        await open(4);
        expect(tab("Comments").textContent).toBe("Comments7");
        await open(5);
        expect(tab("Comments").textContent).toBe("Comments0");
        await open(6);
        expect(tab("Comments").textContent).toBe("Comments");
    });

    it("changes the count only when the read finishes, to the total it returned (438:G25)", async () => {
        counts = { 4: 2 };
        answers = [pageOf([node(1)], 4, "m1"), NETWORK];
        await openComments();
        expect(tab("Comments").textContent).toBe("Comments2");
        answers = ["hold"];
        await click(button("Try again")!);
        expect(tab("Comments").textContent).toBe("Comments2");
        await release(pageOf([node(2), node(3)], 3));
        expect(tab("Comments").textContent).toBe("Comments3");
    });
});
