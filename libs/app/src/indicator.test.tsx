// @vitest-environment jsdom
// Epic #291, story #294: every Raiden page shows an indicator while the repository is on a Raiden
// Project, and says so plainly when Raiden cannot check (D8, D9).
import { act } from "preact/test-utils";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo, type RepoStore } from "./repo.tsx";
import { createSignInController, type SignInController } from "./signin.ts";
import { fakeGitHub, type FakeGitHub, type FakeSync } from "./testing/fakegraph.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const GADGETS: Repo = { owner: "acme", name: "gadgets", url: "https://github.com/acme/gadgets" };
const PAGES: string[] = ["Grooming", "Timeline", "Settings"];

let root: HTMLElement;
let unmount: (() => void) | undefined;
let stored: Record<string, unknown>;
let prefs: PreferenceStore;
let sets: string[];
const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
async function settle(): Promise<void> {
    for (let i = 0; i < 8; i++) {
        await flush();
    }
}

beforeEach(() => {
    root = document.createElement("div");
    document.body.appendChild(root);
    stored = showAllBands();
    sets = [];
    prefs = {
        get: async (k: string) => stored[k],
        set: async (k: string, v: unknown) => {
            sets.push(k);
            stored[k] = v;
        },
    };
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
    vi.restoreAllMocks();
});

interface OpenOptions {
    repo?: RepoStore;
    signIn?: SignInController;
    login?: string;
    banner?: boolean;
    icon?: string;
}
async function open(gateway: FakeGitHub, o: OpenOptions = {}): Promise<void> {
    unmount?.();
    root.innerHTML = "";
    const login: string = o.login ?? "ada";
    await act(async () => {
        unmount = await mountApp(root, {
            initialPage: "grooming",
            prefs,
            signIn: o.signIn ?? createSignInController({ status: async () => login, signIn: async () => ({ login }) }),
            gateway,
            repo: o.repo ?? createRepoStore(WIDGETS),
            banner: o.banner ? { icon: "raiden-128x.png" } : undefined,
            projectIcon: o.icon ?? "raiden-128x.png",
        });
    });
    await settle();
}

function live(sync: FakeSync = {}, rest: Partial<Parameters<typeof fakeGitHub>[0]> = {}): FakeGitHub {
    return fakeGitHub({
        issues: [{ n: 1, title: "One" }],
        sync: { source: null, sprints: [], milestones: [], mayEdit: true, ownerUser: true, ...sync },
        ...rest,
    });
}

const $ = <T extends Element>(sel: string): T | null => root.querySelector<T>(sel);
const eyebrows = (): HTMLElement[] => Array.from(root.querySelectorAll<HTMLElement>(".rd-eyebrow"));
const mark = (): HTMLElement | null => $<HTMLElement>(".rd-eyebrow__mark");
const unknownLine = (): HTMLElement | null => $<HTMLElement>(".rd-eyebrow__unknown");
const tip = (): HTMLElement | null => $<HTMLElement>(".rd-eyebrow .rd-tooltip");
// Raiden's backend is down: the choice read and the Grooming sync both fail.
function down(choice: () => GitHubResult | Promise<GitHubResult> = () => failed): FakeGitHub {
    return fakeGitHub({ issues: [{ n: 1, title: "One" }], sync: () => failed, choice });
}
const choices = (g: FakeGitHub): GitHubRequest[] => g.choiceReads;
async function goTo(page: string): Promise<void> {
    await act(async () => void Array.from(root.querySelectorAll<HTMLElement>(".rd-nav-item")).find((e) => e.textContent?.includes(page))!.click());
    await settle();
}
const failed: GitHubResult = { ok: false, kind: "network" } as GitHubResult;

describe("the indicator on a Raiden Project", () => {
    it("shows on every page to a person who can read the repository, beside the repository name (291:G19)", async () => {
        for (const role of [true, false]) {
            const g = live({ onRaiden: true, mayEdit: role });
            await open(g);
            for (const page of PAGES) {
                await goTo(page);
                expect(eyebrows(), page).toHaveLength(1);
                expect(mark(), page).not.toBeNull();
                expect(eyebrows()[0]!.textContent, page).toContain("acme/widgets");
                const kids: Element[] = Array.from($(".rd-eyebrow")!.children);
                expect(kids.findIndex((k) => k.classList.contains("rd-eyebrow__repo"))).toBeLessThan(kids.findIndex((k) => k.contains(mark())));
            }
        }
    });

    it("shows in the web view's framed layout too, and uses the icon the host supplies (291:G19)", async () => {
        await open(live({ onRaiden: true }), { banner: true, icon: "host-icon.png" });
        expect(mark()?.querySelector("img")?.getAttribute("src")).toBe("host-icon.png");
    });

    it("is the icon, its tooltip and its text alternative both read Raiden Project, and it takes keyboard focus (291:G22)", async () => {
        await open(live({ onRaiden: true }));
        const img = mark()!.querySelector("img")!;
        expect(img.getAttribute("alt")).toBe("Raiden Project");
        const focusable = $<HTMLElement>(".rd-eyebrow__mark [tabindex]")!;
        expect(focusable.tabIndex).toBe(0);
        expect(tip()).toBeNull();
        await act(async () => void focusable.dispatchEvent(new FocusEvent("focusin", { bubbles: true })));
        expect(tip()?.textContent).toBe("Raiden Project");
        await act(async () => void focusable.dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
        expect(tip()).toBeNull();
        await act(async () => void mark()!.dispatchEvent(new MouseEvent("mouseenter")));
        expect(tip()?.textContent).toBe("Raiden Project");
    });

    it("cannot be dismissed, does nothing when clicked, and looks like information, not an error (291:G22)", async () => {
        await open(live({ onRaiden: true }));
        expect(mark()!.querySelector("button")).toBeNull();
        expect($(".rd-eyebrow button")).toBeNull();
        const before: string = root.innerHTML;
        await act(async () => void $<HTMLElement>(".rd-eyebrow__mark [tabindex]")!.click());
        await act(async () => void $<HTMLElement>(".rd-eyebrow__mark [tabindex]")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
        expect(mark()).not.toBeNull();
        expect(root.innerHTML).toBe(before);
        expect(mark()!.closest("[role=alert]")).toBeNull();
        expect(mark()!.className).not.toMatch(/danger|error|warn/);
    });

    it("is sized to the text beside it and uses design-system tokens only (291:G22)", () => {
        const css: string = readFileSync(resolve(__dirname, "../../design-system/components.css"), "utf8");
        const rule: string = /\.rd-eyebrow__mark\b[^{]*\{[^}]*\}/.exec(css)?.[0] ?? "";
        expect(rule).toMatch(/width:\s*1em/);
        expect(rule).toMatch(/height:\s*1em/);
        const block: string = css.split("\n").filter((l) => l.includes("rd-eyebrow")).join("\n");
        expect(block).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    });

    it("appears when the switch is saved, with no reload and no new choice read (291:G20)", async () => {
        const g = live({}, { choice: () => new Promise<GitHubResult | undefined>(() => undefined) });
        await open(g);
        expect(mark()).toBeNull();
        await act(async () => void $<HTMLButtonElement>(".rd-bands__sync-warning button")!.click());
        await settle();
        expect(mark()).not.toBeNull();
        expect($(".rd-bands__sync-warning")).toBeNull();
        expect(unknownLine()).toBeNull();
    });

    it("appears from the Grooming sync's answer when the choice read has not answered (291:G20)", async () => {
        const g = live({ onRaiden: true }, { choice: () => new Promise<GitHubResult | undefined>(() => undefined) });
        await open(g);
        expect(mark()).not.toBeNull();
    });
});

describe("no indicator", () => {
    it("shows none, and no line, on a repository that is not on a Raiden Project, on every page (291:G21)", async () => {
        await open(live());
        for (const page of PAGES) {
            await goTo(page);
            expect(eyebrows(), page).toHaveLength(1);
            expect(mark(), page).toBeNull();
            expect(unknownLine(), page).toBeNull();
        }
    });

    it("shows none while the choice read is running, and none for a repository other than the answer's (291:G21)", async () => {
        const answers: Record<string, (r: GitHubResult) => void> = {};
        const g = live({}, {
            choice: (req) =>
                new Promise<GitHubResult | undefined>((resolve) => {
                    answers[(req.body as { name: string }).name] = (r: GitHubResult) => resolve(r);
                }),
        });
        const repo: RepoStore = createRepoStore(WIDGETS);
        await open(g, { repo });
        await goTo("Timeline");
        expect(mark()).toBeNull();
        expect(unknownLine()).toBeNull();
        await act(async () => void repo.set(GADGETS));
        await settle();
        // The answer for the first repository comes late and must not show for the second.
        await act(async () => answers["widgets"]!({ ok: true, status: 200, body: { onRaiden: true } }));
        await settle();
        expect(mark()).toBeNull();
        await act(async () => answers["gadgets"]!({ ok: true, status: 200, body: { onRaiden: false } }));
        await settle();
        expect(mark()).toBeNull();
        await act(async () => void repo.set(WIDGETS));
        await settle();
        expect(mark()).not.toBeNull();
    });

    it("keeps the indicator when a late not-on answer arrives for a repository known to be on (291:G20, 291:G21)", async () => {
        let release: (r: GitHubResult | undefined) => void = () => undefined;
        const g = live({ onRaiden: true }, { choice: () => new Promise<GitHubResult | undefined>((r) => (release = r)) });
        await open(g);
        expect(mark()).not.toBeNull();
        await act(async () => release({ ok: true, status: 200, body: { onRaiden: false } }));
        await settle();
        expect(mark()).not.toBeNull();
    });

    it("sends one choice read when a page opens and when the repository changes (291:G19)", async () => {
        const g = live();
        const repo: RepoStore = createRepoStore(WIDGETS);
        await open(g, { repo });
        const first: number = choices(g).length;
        expect(first).toBeGreaterThanOrEqual(1);
        expect(choices(g)[0]!.body).toEqual({ owner: "acme", name: "widgets" });
        await goTo("Timeline");
        expect(choices(g).length).toBe(first + 1);
        await act(async () => void repo.set(GADGETS));
        await settle();
        expect(choices(g).at(-1)!.body).toEqual({ owner: "acme", name: "gadgets" });
    });
});

describe("a choice that cannot be read", () => {
    it("shows no indicator, a neutral line that offers Try again, on every page (291:G21, 291:G24)", async () => {
        const g = down();
        await open(g);
        for (const page of PAGES) {
            await goTo(page);
            expect(mark(), page).toBeNull();
            const line = unknownLine()!;
            expect(line, page).not.toBeNull();
            expect(line.textContent).toMatch(/could not check whether this repository is on a Raiden Project/i);
            expect(line.querySelector("button")?.textContent).toBe("Try again");
            expect(line.closest("[role=alert]")).toBeNull();
            expect(eyebrows()[0]!.contains(line)).toBe(true);
        }
    });

    it("never says on or not on, whatever fails: a refusal, a network failure, a throw or a malformed answer (291:G21, 291:G24)", async () => {
        const answers: (() => GitHubResult | Promise<GitHubResult>)[] = [
            () => ({ ok: false, kind: "permission" }) as GitHubResult,
            () => failed,
            () => {
                throw new Error("boom");
            },
            () => ({ ok: true, status: 200, body: { nope: 1 } }),
            () => ({ ok: true, status: 200, body: null }),
        ];
        for (const answer of answers) {
            await open(down(answer));
            expect(mark()).toBeNull();
            expect(unknownLine()).not.toBeNull();
        }
    });

    it("asks again on Try again and shows the answer, with the line gone (291:G24)", async () => {
        let up = false;
        const plain = down(() => (up ? { ok: true, status: 200, body: { onRaiden: false } } : failed));
        await open(plain);
        expect(unknownLine()).not.toBeNull();
        const before: number = choices(plain).length;
        up = true;
        await act(async () => void unknownLine()!.querySelector("button")!.click());
        await settle();
        expect(choices(plain).length).toBe(before + 1);
        expect(unknownLine()).toBeNull();
        expect(mark()).toBeNull();
    });

    it("gives way to a Grooming sync answer that gives the choice (291:G24)", async () => {
        await open(live({ onRaiden: true }, { choice: () => failed }));
        expect(unknownLine()).toBeNull();
        expect(mark()).not.toBeNull();
    });
});

describe("the choice is kept in page memory only", () => {
    it("writes the choice to no browser storage, no preference and no saved copy (291:G23)", async () => {
        const local = vi.spyOn(Storage.prototype, "setItem");
        const cookie = vi.spyOn(document, "cookie", "set");
        const g = live({}, {});
        await open(g);
        await act(async () => void $<HTMLButtonElement>(".rd-bands__sync-warning button")!.click());
        await settle();
        expect(mark()).not.toBeNull();
        for (const call of local.mock.calls) {
            expect(JSON.stringify(call)).not.toMatch(/raiden-project|onRaiden|choice/i);
        }
        expect(cookie).not.toHaveBeenCalled();
        expect(sets.filter((k) => /choice|raiden|project/i.test(k))).toEqual([]);
        expect(JSON.stringify(stored)).not.toMatch(/onRaiden|raiden-project/);
        const source: string = readFileSync(resolve(__dirname, "projectchoice.ts"), "utf8");
        expect(source).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie|\.set\(/);
    });
});

describe("sign out", () => {
    it("shows no indicator and no page content once the person signs out, until they sign in again (291:G28)", async () => {
        let login: string | null = "ada";
        const signIn: SignInController = createSignInController({
            status: async () => login,
            signIn: async () => ({ login: "ada" }),
            signOut: async () => void (login = null),
        });
        await open(live({ onRaiden: true }), { signIn });
        expect(mark()).not.toBeNull();
        await act(async () => void signIn.signOut!());
        await settle();
        expect(mark()).toBeNull();
        expect(eyebrows()).toHaveLength(0);
        expect(unknownLine()).toBeNull();
        expect($(".rd-main")).toBeNull();
        expect(root.textContent).toContain("Sign in to Raiden");
        expect(root.textContent).not.toContain("acme/widgets");
    });
});

describe("one shared heading line", () => {
    it("names the page and the repository through the same eyebrow component on every page (291:G32)", async () => {
        await open(live());
        const names: string[] = [];
        for (const page of PAGES) {
            await goTo(page);
            expect(eyebrows(), page).toHaveLength(1);
            expect(eyebrows()[0]!.className).toContain("rd-text-axis");
            names.push(eyebrows()[0]!.textContent!);
            expect(eyebrows()[0]!.textContent).toMatch(/ · acme\/widgets/);
        }
        expect(new Set(names).size).toBe(PAGES.length);
    });

    it("is the only eyebrow: no page draws its own heading line, and the design system documents it (291:G32)", () => {
        const dir: string = resolve(__dirname);
        for (const f of readdirSync(dir).filter((n) => /\.tsx$/.test(n) && !/\.test\./.test(n) && n !== "eyebrow.tsx")) {
            expect(readFileSync(resolve(dir, f), "utf8"), f).not.toContain("rd-groom__eyebrow");
        }
        const guide: string = readFileSync(resolve(__dirname, "../../design-system/components/Eyebrow.md"), "utf8");
        expect(guide).toContain("Raiden Project");
        expect(readFileSync(resolve(__dirname, "../../design-system/components.css"), "utf8")).toContain(".rd-eyebrow");
    });
});
