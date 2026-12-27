// @vitest-environment jsdom
import { act } from "preact/test-utils";
import { render } from "preact";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import type { GitHubGateway } from "./gateway.ts";
import type { Repo } from "./repo.tsx";
import type { SyncLoad } from "./groomingsync.ts";
import { AllProjectsPage, NO_SPRINTS_MESSAGE } from "./allprojectspage.tsx";
import { RECORDS_PATH, type Reads } from "./allprojectsload.ts";

const repo = (full: string): Repo => {
    const [owner, name] = full.split("/") as [string, string];
    return { owner, name, url: `https://github.com/${full}` };
};
const sync = (project: string | null): SyncLoad => ({
    ok: true, source: null, backlogProject: project,
    sprints: [{ id: "F#a1", field: "F", iteration: "a1", name: "S1", start: "2026-12-01", end: "2026-12-14", synced: true }],
    milestones: [], goals: {}, mayEdit: false, ownerUser: false, onRaiden: false, objectives: {}, objectiveLimit: 3,
    assignments: new Map(), orders: new Map(), placements: new Map(),
});

let root: HTMLElement;
const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
beforeEach(() => {
    root = document.createElement("div");
    document.body.append(root);
});
afterEach(() => {
    render(null, root);
    root.remove();
});

function records(answer: GitHubResult | "throw"): { gateway: GitHubGateway; seen: GitHubRequest[] } {
    const seen: GitHubRequest[] = [];
    return {
        seen,
        gateway: {
            async request(request) {
                seen.push(request);
                if (answer === "throw") {
                    throw new Error("offline");
                }
                return answer;
            },
        },
    };
}
const ok = (...names: string[]): GitHubResult => ({ ok: true, status: 200, body: { repositories: names.map((n) => ({ owner: n.split("/")[0], name: n.split("/")[1] })) } });
async function show(gateway: GitHubGateway, reachable: Repo[], reads?: Reads, complete = true): Promise<void> {
    await act(async () => {
        render(<AllProjectsPage gateway={gateway} login="ada" reachable={reachable} complete={complete} reads={reads} />, root);
    });
    for (let i = 0; i < 6; i++) {
        await flush();
    }
}
const reads = (over: Partial<Reads> = {}): Reads => ({
    sync: async (_g, r) => sync(r.name === "shared1" || r.name === "shared2" ? "P1" : null),
    backlog: async () => ({ ok: true, issues: [], hidden: 0 }),
    sprintValues: async (_g, issues) => ({ ok: true, issues, hidden: 0 }),
    projectTitle: async () => "Platform",
    ...over,
});

describe("the All Projects page's loading", () => {
    it("tells the person to open a repository that has sprints in Grooming first when none is included (337:G10)", async () => {
        const { gateway } = records(ok());
        await show(gateway, [repo("acme/a")]);
        expect(root.textContent).toContain(NO_SPRINTS_MESSAGE);
        expect(NO_SPRINTS_MESSAGE).toMatch(/open a repository that has sprints in Grooming first/i);
    });

    it("shows a failure with Try again, never the no-sprints message, when discovery fails (337:G10)", async () => {
        const { gateway, seen } = records("throw");
        await show(gateway, [repo("acme/a")]);
        expect(root.textContent).not.toContain(NO_SPRINTS_MESSAGE);
        const again = Array.from(root.querySelectorAll("button")).find((b) => b.textContent === "Try again")!;
        expect(again).toBeTruthy();
        await act(() => again.click());
        await flush();
        expect(seen).toHaveLength(2);
    });

    it("waits for the complete reachable list before it asks the backend anything (337:G6)", async () => {
        const { gateway, seen } = records(ok("acme/a"));
        await show(gateway, [repo("acme/a")], reads(), false);
        expect(seen).toEqual([]);
        expect(root.textContent).not.toContain(NO_SPRINTS_MESSAGE);
        expect(seen.length).toBe(0);
    });

    it("shows nothing from a repository the person cannot read, not even its name (337:G7, 337:G8)", async () => {
        const { gateway } = records(ok("acme/a", "acme/secret"));
        await show(gateway, [repo("acme/a"), repo("acme/secret")], reads({ sync: async (_g, r) => (r.name === "secret" ? { ok: false, cause: "cannot-read" } : sync(null)) }));
        expect(root.textContent).toContain("acme/a");
        expect(root.textContent).not.toContain("secret");
        expect(root.querySelector("[role=alert]")).toBeNull();
    });

    it("shows one origin for repositories that share a project (337:G11)", async () => {
        const { gateway } = records(ok("acme/shared1", "acme/shared2", "acme/solo"));
        await show(gateway, [repo("acme/shared1"), repo("acme/shared2"), repo("acme/solo")], reads());
        const origins = Array.from(root.querySelectorAll("[data-origin]")).map((o) => o.textContent);
        expect(origins).toEqual(["acme/solo", "Platform"]);
    });

    it("shows a progress count until every repository has answered, then the view (337:G19)", async () => {
        const { gateway } = records(ok("acme/a", "acme/b"));
        let release: () => void = () => {};
        const held = new Promise<void>((r) => (release = r));
        await show(gateway, [repo("acme/a"), repo("acme/b")], reads({ sync: async (_g, r) => (r.name === "b" ? (await held, sync(null)) : sync(null)) }));
        expect(root.textContent).toMatch(/Loaded 1 of 2/);
        expect(root.querySelector("[data-origin]")).toBeNull();
        release();
        for (let i = 0; i < 4; i++) {
            await flush();
        }
        expect(root.textContent).not.toMatch(/Loaded/);
        expect(root.querySelectorAll("[data-origin]")).toHaveLength(2);
    });

    it("names a repository that failed, shows the others, and Try again reloads only it (337:G19)", async () => {
        const { gateway } = records(ok("acme/a", "acme/flaky"));
        const syncs: string[] = [];
        let flaky = false;
        const r = reads({
            sync: async (_g, repo) => {
                syncs.push(repo.name);
                return repo.name === "flaky" && !flaky ? { ok: false, cause: "rate-limit" } : sync(null);
            },
        });
        await show(gateway, [repo("acme/a"), repo("acme/flaky")], r);
        expect(root.textContent).toContain("acme/flaky");
        expect(root.querySelectorAll("[data-origin]")).toHaveLength(1);
        flaky = true;
        syncs.length = 0;
        await act(() => Array.from(root.querySelectorAll("button")).find((b) => b.textContent === "Try again")!.click());
        for (let i = 0; i < 4; i++) {
            await flush();
        }
        expect(syncs).toEqual(["flaky"]);
        expect(root.querySelectorAll("[data-origin]")).toHaveLength(2);
        expect(root.querySelector("[role=alert]")).toBeNull();
    });

    it("has no control that moves, orders, creates or edits anything, and sends only the check and the syncs (337:G17)", async () => {
        const { gateway, seen } = records(ok("acme/a"));
        await show(gateway, [repo("acme/a")], reads());
        expect(root.querySelectorAll("[draggable=true], textarea, select")).toHaveLength(0);
        // Only the band-filter menu and project disclosures accompany the search field.
        expect(Array.from(root.querySelectorAll("input")).map((i) => i.type)).toEqual(["search"]);
        expect(root.querySelectorAll("button:not(.rd-all-group__toggle)")).toHaveLength(1);
        expect(seen.map((s) => `${s.method} ${s.path}`)).toEqual([`POST ${RECORDS_PATH}`]);
    });
});
