// @vitest-environment jsdom
// Epic #312, story #318: a lookup that fails says why, leaves the backlog usable, and never shows
// an answer for something the box no longer asks for. The property tests use a seeded generator,
// so a failure can be replayed.
import { render, type VNode } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubFailureKind, GitHubRequest, GitHubResult } from "@raiden/shared";
import { loadFoundIssue, LOOKUP_PAUSE_MS, lookupMessage, useFoundIssue, type Lookup, type LookupCause } from "./foundissue.tsx";
import type { GitHubGateway } from "./gateway.ts";
import { mountApp } from "./mount.tsx";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, type FakeGitHub, type FakeIssue } from "./testing/fakegraph.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const GADGETS: Repo = { owner: "acme", name: "gadgets", url: "https://github.com/acme/gadgets" };
const SPRINT = { id: "F#now", field: "F", iteration: "now", name: "Sprint now", start: "2026-11-16", end: "2026-11-29", origin: "github" };
const ISSUES: FakeIssue[] = [
    { n: 112, sprints: [["P", "F", "now"]] },
    { n: 120 },
    { n: 12, state: "CLOSED", title: "Old twelve" },
];

function rng(seed: number): () => number {
    let s = seed;
    return () => {
        s = (s * 1664525 + 1013904223) % 4294967296;
        return s / 4294967296;
    };
}
const pick = <T,>(r: () => number, list: T[]): T => list[Math.floor(r() * list.length)]!;

const answer = (body: unknown): GitHubResult => ({ ok: true, status: 200, body });
const stub = (result: GitHubResult): GitHubGateway => ({ request: async () => result });
const NOTHING: GitHubResult = answer({ data: { repository: { issue: null } } });
const FAILURES: [GitHubResult, LookupCause, RegExp][] = [
    [{ ok: false, kind: "network" }, "network", /could not be reached/],
    [{ ok: false, kind: "rate-limit" }, "rate-limit", /rate limit/],
    [answer({ errors: [{ type: "RATE_LIMITED" }] }), "rate-limit", /rate limit/],
    [{ ok: false, kind: "sign-in-needed" }, "signed-out", /signed out/],
    [{ ok: false, kind: "other" }, "other", /refused/],
    [answer({ data: null, errors: [{ type: "INTERNAL" }] }), "other", /refused/],
];

describe("what a lookup answer means", () => {
    it("reads every refusal of access as not found, with no retry (312:G16, 318:AC1)", async () => {
        const types: string[] = ["NOT_FOUND", "FORBIDDEN"];
        for (let seed = 1; seed <= 200; seed++) {
            const r = rng(seed);
            const path: string[] = pick(r, [["repository"], ["repository", "issue"]]);
            const result: GitHubResult = pick<GitHubResult>(r, [
                NOTHING,
                { ok: false, kind: "permission" },
                answer({ data: { repository: path.length === 1 ? null : { issue: null } }, errors: [{ type: pick(r, types), path }] }),
            ]);
            const number: number = 1 + Math.floor(r() * 100000);
            expect(await loadFoundIssue(stub(result), WIDGETS, number, null), `seed ${seed}`).toEqual({ ok: false, cause: "not-found" });
        }
        const message = lookupMessage(7, "not-found");
        expect(message.text).toBe("Issue #7 was not found, or you cannot read it.");
        expect(message.retry).toBe(false);
    });

    it("names the cause of every other failure and allows a retry (312:G17, 318:AC2)", async () => {
        for (let seed = 1; seed <= 200; seed++) {
            const r = rng(seed);
            const [result, cause, text] = pick(r, FAILURES);
            const number: number = 1 + Math.floor(r() * 100000);
            expect(await loadFoundIssue(stub(result), WIDGETS, number, null), `seed ${seed}`).toEqual({ ok: false, cause });
            const message = lookupMessage(number, cause);
            expect(message.text, `seed ${seed}`).toMatch(text);
            expect(message.text, `seed ${seed}`).toContain(`#${number}`);
            expect(message.retry, `seed ${seed}`).toBe(true);
        }
    });
});

let root: HTMLElement;
let unmount: (() => void) | undefined;
let gateway: FakeGitHub;

beforeEach(() => {
    root = document.createElement("div");
    document.body.appendChild(root);
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    render(null, root);
    root.remove();
    vi.useRealTimers();
});

const wait = (ms: number): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
async function settle(): Promise<void> {
    for (let i = 0; i < 10; i++) {
        await wait(0);
    }
}

const isLookup = (request: GitHubRequest): boolean => (request.body as { query?: string } | undefined)?.query?.startsWith("query FoundIssue") === true;

// `lookup` answers each lookup when it returns a result; otherwise the fake answers it.
async function open(lookup: () => GitHubResult | undefined | Promise<GitHubResult | undefined>): Promise<void> {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 20, 12, 0, 0));
    gateway = fakeGitHub({
        issues: ISSUES,
        sync: { source: { project: "P", field: "F", fieldName: "Sprint" }, sprints: [SPRINT], mayEdit: true },
        override: (_: number, request: GitHubRequest) => (isLookup(request) ? lookup() : undefined),
    });
    await act(async () => {
        unmount = await mountApp(root, {
            initialPage: "grooming",
            prefs: { get: async () => undefined, set: async () => undefined },
            signIn: createSignInController({ status: async () => "ada", signIn: async () => ({ login: "ada" }) }),
            gateway,
            repo: createRepoStore(WIDGETS),
        });
    });
    await settle();
}
async function input(text: string): Promise<void> {
    await act(async () => {
        const box: HTMLInputElement = root.querySelector("input[aria-label='Filter backlog']")!;
        box.value = text;
        box.dispatchEvent(new Event("input", { bubbles: true }));
    });
}
async function type(text: string): Promise<void> {
    await input(text);
    await wait(LOOKUP_PAUSE_MS + 50);
    await settle();
}
const messages = (): string[] => Array.from(root.querySelectorAll(".rd-lb-lookup [role=status]"), (el) => el.textContent!);
const retry = (): HTMLButtonElement | null => root.querySelector(".rd-lb-lookup button");
const found = (): string[] => Array.from(root.querySelectorAll<HTMLElement>(".rd-lb-found"), (el) => el.dataset.num!);
const rows = (): string[] => Array.from(root.querySelectorAll<HTMLElement>(".rd-lb-row"), (el) => el.dataset.num!).sort();

describe("the lookup message", () => {
    it("says once that the issue was not found or cannot be read, with no Try again (312:G16, 318:AC1)", async () => {
        await open(() => undefined);
        await type("999");
        expect(messages()).toEqual(["Issue #999 was not found, or you cannot read it."]);
        expect(retry()).toBeNull();
    });

    it("names a network failure, and Try again repeats only the lookup (312:G17, 318:AC2)", async () => {
        let down: boolean = true;
        await open(() => (down ? { ok: false, kind: "network" } : undefined));
        await type("12");
        expect(messages()).toEqual([expect.stringContaining("GitHub could not be reached")]);
        expect(retry()!.textContent).toBe("Try again");
        const before: number = gateway.requests.length;
        const backend: number = gateway.backend.length;
        down = false;
        await act(async () => retry()!.click());
        await wait(LOOKUP_PAUSE_MS + 50);
        await settle();
        expect(gateway.requests.slice(before).map(isLookup)).toEqual([true]);
        expect(gateway.backend.length).toBe(backend);
        expect(found()).toEqual(["12"]);
        expect(messages()).toEqual([]);
    });

    it("leaves the bands, side sheet and loaded matches usable (312:G18, 318:AC3)", async () => {
        await open(() => ({ ok: false, kind: "rate-limit" }));
        await input("12");
        const markup = (): string => root.querySelector(".rd-groom__body")!.querySelector('.rd-lb-row[data-num="112"]')!.outerHTML;
        const before: string = markup();
        await type("12");
        expect(messages()).toEqual([expect.stringContaining("rate limit")]);
        expect(rows()).toEqual(["112", "120"]);
        expect(markup()).toBe(before);
        expect(root.querySelector('.rd-band[data-sprint="F#now"]')).not.toBeNull();
        expect(root.querySelector(".rd-sheet")).not.toBeNull();
        expect(root.querySelector(".rd-lb-failed")).toBeNull();
        await input("");
        expect(messages()).toEqual([]);
        expect(rows()).toEqual(["112", "120"]);
    });

    it("never shows the failure of a lookup for earlier text (312:G19, 318:AC4)", async () => {
        let release: () => void = () => {};
        const held: Promise<void> = new Promise((r) => (release = r));
        let first: boolean = true;
        await open(async () => {
            if (first) {
                first = false;
                await held;
                return { ok: false, kind: "network" };
            }
            return undefined;
        });
        await type("13");
        await type("12");
        await act(async () => release());
        await settle();
        expect(messages()).toEqual([]);
        expect(found()).toEqual(["12"]);
    });
});

describe("answers for something else", () => {
    interface Asked {
        login: string;
        repo: Repo;
        number: number | null;
    }
    interface Sent {
        ok: boolean;
        // How many times the question had changed when this was sent.
        epoch: number;
        release: () => void;
        released: boolean;
    }

    it("never shows a success or a failure for other text, another repository or another person (312:G19, 318:AC4)", async () => {
        for (let seed = 1; seed <= 60; seed++) {
            const r = rng(seed);
            vi.useFakeTimers();
            const sent: Sent[] = [];
            let epoch: number = 0;
            const lookups: GitHubGateway = {
                request: (request: GitHubRequest): Promise<GitHubResult> => {
                    const { number, name } = (request.body as { variables: { number: number; name: string } }).variables;
                    const ok: boolean = r() < 0.5;
                    const node = { id: `I_${number}`, number, title: "T", state: "OPEN", repository: { nameWithOwner: `acme/${name}` }, issueType: null, labels: { nodes: [] } };
                    return new Promise((resolve) => {
                        const one: Sent = {
                            ok,
                            epoch,
                            released: false,
                            release: () => {
                                one.released = true;
                                resolve(ok ? answer({ data: { repository: { issue: node } } }) : { ok: false, kind: pick<GitHubFailureKind>(r, ["network", "other"]) });
                            },
                        };
                        sent.push(one);
                    });
                },
            };
            let shown: Lookup = { issue: null, failure: null, retry: () => {} };
            function Probe({ asked }: { asked: Asked }): VNode | null {
                shown = useFoundIssue(lookups, asked.repo, asked.login, null, asked.number);
                return null;
            }
            let asked: Asked = { login: "ada", repo: WIDGETS, number: 1 };
            for (let step = 0; step < 12; step++) {
                const next: Asked = r() < 0.6 ? { login: pick(r, ["ada", "bo"]), repo: pick(r, [WIDGETS, GADGETS]), number: pick(r, [1, 2, null]) } : asked;
                if (next.login !== asked.login || next.repo !== asked.repo || next.number !== asked.number) {
                    epoch++;
                }
                asked = next;
                await act(async () => render(<Probe asked={asked} />, root));
                if (r() < 0.7) {
                    await act(async () => void (await vi.advanceTimersByTimeAsync(LOOKUP_PAUSE_MS)));
                }
                const pending: Sent[] = sent.filter((s) => !s.released);
                if (pending.length > 0 && r() < 0.7) {
                    await act(async () => pick(r, pending).release());
                }
                const current: Sent[] = sent.filter((s) => s.released && s.epoch === epoch);
                const at: string = `seed ${seed} step ${step}`;
                if (shown.issue !== null) {
                    expect(current.some((s) => s.ok), at).toBe(true);
                    expect(shown.issue.number, at).toBe(asked.number);
                    expect(shown.issue.repo, at).toBe(`acme/${asked.repo.name}`);
                }
                if (shown.failure !== null) {
                    expect(current.some((s) => !s.ok), at).toBe(true);
                    expect(shown.failure.number, at).toBe(asked.number);
                }
            }
            await act(async () => render(null, root));
            vi.useRealTimers();
        }
    });
});
