// @vitest-environment jsdom
// Epic #312, story #317: a found issue's row shows its type, and marks a closed one.
import { readFileSync } from "node:fs";
import { fileURLToPath, URL as NodeURL } from "node:url";
import { render, type VNode } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LiveIssue } from "./backlogload.ts";
import { FoundRow } from "./foundissue.tsx";
import { LiveRef } from "./livebacklog.tsx";
import { mountApp } from "./mount.tsx";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, type FakeIssue } from "./testing/fakegraph.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const CSS_TEXT: string = readFileSync(fileURLToPath(new NodeURL("./app.css", import.meta.url)), "utf8");
const TYPES: (string | null)[] = ["Epic", "Story", "Decision Record", "Bug", "Task", "Milestone", "Initiative", "Question", null];
const LABELS: string[] = ["epic", "story", "bug", "task", "needs-refinement", "docs"];

function rng(seed: number): () => number {
    let s = seed;
    return () => {
        s = (s * 1664525 + 1013904223) % 4294967296;
        return s / 4294967296;
    };
}
const SEEDS: number[] = Array.from({ length: 300 }, (_, i) => i + 1);
const pick = <T,>(r: () => number, list: T[]): T => list[Math.floor(r() * list.length)]!;

function anyIssue(seed: number, state: "OPEN" | "CLOSED"): LiveIssue {
    const r = rng(seed * 7919);
    return {
        id: `I_${seed}`,
        number: seed,
        title: `Issue ${seed}`,
        state,
        // A renamed repository answers under another name, and its link carries its own label.
        repo: pick(r, ["acme/widgets", "Acme/Widgets", "acme/gadgets", "other/thing"]),
        issueType: pick(r, TYPES),
        labels: LABELS.filter(() => r() < 0.3),
        parentId: null,
        inQuery: false,
    };
}

let root: HTMLElement;
let unmount: (() => void) | undefined;

beforeEach(() => {
    root = document.createElement("div");
    document.body.appendChild(root);
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    render(null, root);
    root.remove();
});

function draw(node: VNode): HTMLElement {
    render(null, root);
    render(node, root);
    return root;
}
const icon = (): HTMLElement => root.querySelector<HTMLElement>(".rd-ref__icon")!;
const mark = (): HTMLElement | null => root.querySelector<HTMLElement>(".rd-ref__closed");

// What a screen reader reads: a label replaces the content, and hidden parts are skipped.
function spoken(node: Node): string {
    if (!(node instanceof Element)) {
        return node.textContent ?? "";
    }
    if (node.getAttribute("aria-hidden") === "true") {
        return "";
    }
    return node.getAttribute("aria-label") ?? Array.from(node.childNodes, spoken).join(" ");
}

describe("a found row's type and state", () => {
    it("gives an open found row the loaded row's type icon and color, with no closed mark (317:AC1, 317:AC2, 312:G13)", () => {
        for (const seed of SEEDS) {
            const issue: LiveIssue = anyIssue(seed, "OPEN");
            draw(<LiveRef issue={issue} current={WIDGETS} />);
            const loaded: string = icon().outerHTML;
            draw(<FoundRow issue={issue} current={WIDGETS} />);
            expect(icon().outerHTML, `seed ${seed}`).toBe(loaded);
            expect(mark(), `seed ${seed}`).toBeNull();
            expect(spoken(root), `seed ${seed}`).not.toMatch(/closed/i);
        }
    });

    it("keeps a closed found row's type icon and adds a closed mark and color (317:AC2, 312:G14)", () => {
        for (const seed of SEEDS) {
            const issue: LiveIssue = anyIssue(seed, "CLOSED");
            draw(<LiveRef issue={{ ...issue, state: "OPEN" }} current={WIDGETS} />);
            const open: HTMLElement = icon();
            const shape: string = open.innerHTML;
            const kind: string | undefined = open.dataset.kind;
            draw(<FoundRow issue={issue} current={WIDGETS} />);
            expect(icon().innerHTML, `seed ${seed}`).toBe(shape);
            expect(icon().dataset.kind, `seed ${seed}`).toBe(kind);
            expect(icon().classList.contains("is-closed"), `seed ${seed}`).toBe(true);
            expect(mark()!.querySelector("svg"), `seed ${seed}`).not.toBeNull();
        }
    });

    it("colors the closed icon and mark with a design-system token that beats the type color (312:G14)", () => {
        const rule: RegExpExecArray = /\.rd-ref__icon\.is-closed,\s*\.rd-ref__closed\s*\{\s*color:\s*var\(--rd-done\);\s*\}/.exec(CSS_TEXT)!;
        expect(rule).not.toBeNull();
        // Equal specificity, so the later rule wins.
        expect(rule.index).toBeGreaterThan(CSS_TEXT.lastIndexOf(".rd-ref__icon[data-kind="));
    });

    it("has a screen reader read a closed found row as closed (317:AC3, 312:G15)", () => {
        for (const seed of SEEDS) {
            for (const current of [WIDGETS, { ...WIDGETS, url: "" }]) {
                draw(<FoundRow issue={anyIssue(seed, "CLOSED")} current={current} />);
                const ref: Element = root.querySelector(".rd-ref")!;
                expect(spoken(ref), `seed ${seed}`).toMatch(/\bclosed\b/);
            }
        }
    });
});

describe("in Grooming", () => {
    const ISSUES: FakeIssue[] = [
        { n: 1, issueType: "Bug" },
        { n: 2, issueType: "Bug", state: "CLOSED" },
        { n: 3, issueType: "Bug", inQuery: false },
    ];
    const wait = (ms: number): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, ms))));

    async function type(text: string): Promise<void> {
        const box: HTMLInputElement = root.querySelector<HTMLInputElement>("input[aria-label='Filter backlog']")!;
        await act(async () => {
            box.value = text;
            box.dispatchEvent(new Event("input", { bubbles: true }));
        });
        await wait(350);
        for (let i = 0; i < 10; i++) {
            await wait(0);
        }
    }

    it("marks a closed found issue and not an open one (317:AC1, 317:AC2, 317:AC3, 312:G13, 312:G14, 312:G15)", async () => {
        await act(async () => {
            unmount = await mountApp(root, {
                initialPage: "grooming",
                prefs: { get: async () => undefined, set: async () => {} },
                signIn: createSignInController({ status: async () => "ada", signIn: async () => ({ login: "ada" }) }),
                gateway: fakeGitHub({ issues: ISSUES, sync: { source: null, sprints: [] } }),
                repo: createRepoStore(WIDGETS),
            });
        });
        for (let i = 0; i < 10; i++) {
            await wait(0);
        }
        const loaded: string = root.querySelector('.rd-lb-row[data-num="1"] .rd-ref__icon')!.outerHTML;

        await type("3");
        const open: HTMLElement = root.querySelector<HTMLElement>(".rd-lb-found")!;
        expect(open.querySelector(".rd-ref__icon")!.outerHTML).toBe(loaded);
        expect(open.querySelector(".rd-ref__closed")).toBeNull();

        await type("2");
        const closed: HTMLElement = root.querySelector<HTMLElement>(".rd-lb-found")!;
        expect(closed.querySelector(".rd-ref__icon")!.getAttribute("data-kind")).toBe("bug");
        expect(closed.querySelector(".rd-ref__icon.is-closed")).not.toBeNull();
        expect(spoken(closed.querySelector(".rd-ref")!)).toMatch(/\bclosed\b/);
        expect(root.querySelector(".rd-lb-row .rd-ref__closed")).toBeNull();
    });
});
