// Epic #312, story #315: the pure rules of the number lookup. The property tests use a seeded
// generator, as the placement rule's tests do, so a failure can be replayed.
import { describe, expect, it } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { filterEntries, placeSprints, type BandEntry } from "./bands.tsx";
import { buildTree, filterTree, type LiveIssue, type TreeNode } from "./backlogload.ts";
import { foundBand, loadedMatch, loadFoundIssue, numberQuery } from "./foundissue.tsx";
import type { Sprint, SyncSource } from "./groomingsync.ts";
import type { Repo } from "./repo.tsx";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const SOURCE: SyncSource = { project: "P", field: "F", fieldName: "Sprint" };

function rng(seed: number): () => number {
    let s = seed;
    return () => {
        s = (s * 1664525 + 1013904223) % 4294967296;
        return s / 4294967296;
    };
}
const SEEDS: number[] = Array.from({ length: 300 }, (_, i) => i + 1);
const pick = <T>(r: () => number, list: T[]): T => list[Math.floor(r() * list.length)]!;

const issue = (n: number, extra: Partial<LiveIssue> = {}): LiveIssue => ({
    id: `I_${n}`, number: n, title: `Issue ${n}`, state: "OPEN", repo: "acme/widgets", parentId: null, inQuery: true, ...extra,
});
const sprint = (i: number, synced: boolean, end: string = "2026-12-31"): Sprint => ({
    id: `S${i}`, field: synced ? "F" : "", iteration: synced ? `it${i}` : "", name: `Sprint ${i}`, start: "2026-01-01", end, synced,
});

describe("number query", () => {
    it("reads a bare number, one leading # and surrounding spaces the same way (312:G4)", () => {
        for (const seed of SEEDS) {
            const r = rng(seed);
            const n: number = 1 + Math.floor(r() * 100000);
            const pad = (): string => " ".repeat(Math.floor(r() * 3));
            expect(numberQuery(`${pad()}${r() < 0.5 ? "#" : ""}${n}${pad()}`), `seed ${seed}`).toBe(n);
        }
    });

    it("gives no number for text that is not digits only (312:G4)", () => {
        const chars: string[] = ["1", "2", " ", "#", "a", "-", ".", "e", "+"];
        for (const seed of SEEDS) {
            const r = rng(seed);
            const text: string = Array.from({ length: Math.floor(r() * 6) }, () => pick(r, chars)).join("");
            const bare: string = text.trim().replace(/^#/, "");
            expect(numberQuery(text) !== null, `seed ${seed} ${JSON.stringify(text)}`).toBe(/^[12]+$/.test(bare));
        }
    });
});

describe("on-screen match", () => {
    it("is exactly a readable loaded issue of the current repository with that number, row or crumb (312:G2, 312:G22)", () => {
        for (const seed of SEEDS) {
            const r = rng(seed);
            const issues: LiveIssue[] = Array.from({ length: Math.floor(r() * 8) }, () =>
                issue(1 + Math.floor(r() * 20), {
                    repo: pick(r, ["acme/widgets", "Acme/Widgets", "acme/other"]),
                    inQuery: r() < 0.5,
                    hidden: r() < 0.1,
                }),
            );
            const n: number = 1 + Math.floor(r() * 20);
            const want: LiveIssue | null = issues.find((i) => !i.hidden && i.repo.toLowerCase() === "acme/widgets" && i.number === n) ?? null;
            expect(loadedMatch(issues, WIDGETS, n), `seed ${seed}`).toBe(want);
        }
    });
});

describe("placement of a found issue", () => {
    it("takes the project iteration first, then the saved assignment, else no sprint (312:G5)", () => {
        const sprints: Sprint[] = [sprint(1, true), sprint(2, true), sprint(3, false)];
        for (const seed of SEEDS) {
            const r = rng(seed);
            const linked: boolean = r() < 0.5;
            const iteration: string | null = pick(r, [null, "it1", "it2", "gone"]);
            const saved: string | null | undefined = pick(r, [undefined, null, "S1", "S3", "nowhere"]);
            const found: LiveIssue = issue(5, { iterations: iteration ? [{ project: "P", field: "F", iteration }] : [] });
            const assignments: Map<string, string | null> = new Map(saved === undefined ? [] : [[found.id, saved]]);
            const fromProject: string | null = linked && iteration === "it1" ? "S1" : linked && iteration === "it2" ? "S2" : null;
            const want: string | null = linked
                ? (fromProject ?? (saved === "S3" ? "S3" : null))
                : saved === "S1" || saved === "S3" ? saved : null;
            expect(foundBand(found, sprints, linked ? SOURCE : null, assignments, new Map()), `seed ${seed}`).toBe(want);
        }
    });
});

describe("band override", () => {
    it("adds only the held sprint's band to what the hide switches show, and changes nothing without one (312:G8)", () => {
        for (const seed of SEEDS) {
            const r = rng(seed);
            const sprints: Sprint[] = Array.from({ length: 1 + Math.floor(r() * 6) }, (_, i) =>
                sprint(i, true, pick(r, ["2026-01-31", "2027-01-31"])),
            );
            const entries: BandEntry[] = placeSprints(sprints, [], new Map());
            const filters = { hideCompleted: r() < 0.5, hideEmpty: r() < 0.5 };
            const occupied: Set<string> = new Set(sprints.filter(() => r() < 0.4).map((s) => s.id));
            const held: string = pick(r, sprints).id;
            const ids = (list: BandEntry[]): string[] => list.flatMap((e) => (e.kind === "sprint" ? [e.sprint.id] : []));
            const without: string[] = ids(filterEntries(entries, filters, "2026-06-01", occupied, null));
            const withHeld: string[] = ids(filterEntries(entries, filters, "2026-06-01", occupied, null, new Set(), held));
            expect(withHeld, `seed ${seed}`).toEqual(ids(entries).filter((id) => id === held || without.includes(id)));
        }
    });
});

describe("text filter beside a lookup", () => {
    const numbers = (tree: TreeNode[]): number[] => tree.flatMap((t) => [t.issue.number, ...numbers(t.children)]);
    it("keeps every row whose number or title matches, under its parents, ignoring case and a leading # (312:G20, 312:G3)", () => {
        for (const seed of SEEDS) {
            const r = rng(seed);
            const issues: LiveIssue[] = Array.from({ length: 1 + Math.floor(r() * 30) }, (_, i) =>
                issue(i + 1, { title: pick(r, ["Alpha", "beta 1", "Gamma 12"]), parentId: i > 0 && r() < 0.5 ? `I_${1 + Math.floor(r() * i)}` : null }),
            );
            const text: string = pick(r, ["1", "#1", "2", "12", "#20", "ALPHA", "a 1"]);
            const shown: number[] = numbers(filterTree(buildTree(issues), text));
            const bare: string = text.toLowerCase();
            for (const i of issues) {
                const digits: string = bare.replace("#", "");
                if (i.title.toLowerCase().includes(bare) || (/^\d+$/.test(digits) && String(i.number).includes(digits))) {
                    expect(shown, `seed ${seed}`).toContain(i.number);
                    if (i.parentId) {
                        expect(shown, `seed ${seed}`).toContain(Number(i.parentId.slice(2)));
                    }
                }
            }
        }
    });

    it("reads leading zeros as the lookup does, so the row of that number shows (312:G2, 312:G20)", () => {
        const shown: number[] = numbers(filterTree(buildTree([issue(12, { title: "Alpha" }), issue(7, { title: "Beta" })]), "#012"));
        expect(numberQuery("#012")).toBe(12);
        expect(shown).toEqual([12]);
    });
});

describe("the lookup read", () => {
    const gatewayFor = (result: GitHubResult, sent: GitHubRequest[] = []) => ({
        request: async (request: GitHubRequest): Promise<GitHubResult> => {
            sent.push(request);
            return result;
        },
    });
    const answer = (body: unknown): GitHubResult => ({ ok: true, status: 200, body });

    it("resolves a pull request's number, an empty answer and an access refusal as not found (312:G6, 312:G16)", async () => {
        const refusals: GitHubResult[] = [
            answer({ data: { repository: { issue: null } }, errors: [{ type: "NOT_FOUND", path: ["repository", "issue"] }] }),
            answer({ data: { repository: { issue: null } } }),
            answer({ data: { repository: { issue: null } }, errors: [{ type: "FORBIDDEN", path: ["repository", "issue"] }] }),
            answer({ data: { repository: null }, errors: [{ type: "NOT_FOUND", path: ["repository"] }] }),
            { ok: false, kind: "permission" },
        ];
        for (const result of refusals) {
            expect(await loadFoundIssue(gatewayFor(result), WIDGETS, 7, SOURCE)).toEqual({ ok: false, cause: "not-found" });
        }
    });

    it("keeps another failure apart from not found", async () => {
        expect(await loadFoundIssue(gatewayFor({ ok: false, kind: "rate-limit" }), WIDGETS, 7, null)).toEqual({ ok: false, cause: "rate-limit" });
    });

    it("sends one read to GitHub, not to the backend, with no parents or children (312:G7)", async () => {
        const sent: GitHubRequest[] = [];
        await loadFoundIssue(gatewayFor(answer({ data: { repository: { issue: null } } }), sent), WIDGETS, 7, SOURCE);
        expect(sent).toHaveLength(1);
        expect(sent[0]!.to ?? "github").toBe("github");
        const query: string = (sent[0]!.body as { query: string }).query;
        expect(query).not.toMatch(/parent|subIssues|mutation/);
    });

    it("answers a number past GitHub's range as not found without a read (312:G16)", async () => {
        const sent: GitHubRequest[] = [];
        expect(await loadFoundIssue(gatewayFor(answer({}), sent), WIDGETS, 99999999999, null)).toEqual({ ok: false, cause: "not-found" });
        expect(sent).toHaveLength(0);
    });
});
