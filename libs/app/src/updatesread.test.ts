// The updates read over sprints that span repositories (epic #393, story #403, D4). The worlds come
// from a fixed seed, so a failure repeats.
import { describe, expect, it } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import type { LiveIssue } from "./backlogload.ts";
import { loadUpdates, NOT_SHOWN, type SprintUpdates } from "./updatesread.ts";

type Random = (below: number) => number;
function seeded(seed: number): Random {
    let state: number = seed;
    return (below: number): number => {
        state = (state * 1103515245 + 12345) % 2147483648;
        return Math.floor((state / 2147483648) * below);
    };
}

const issue = (number: number, repo: string): LiveIssue => ({ id: `I_${number}`, number, title: `Issue ${number}`, issueType: null, labels: [], state: "OPEN", repo, parentId: null, inQuery: true });
const NOT_MEMBER: GitHubResult = { ok: false, kind: "permission", reason: "not-a-member" };
const FAILURES: GitHubResult[] = [
    { ok: false, kind: "permission" },
    { ok: false, kind: "network" },
    { ok: false, kind: "rate-limit" },
    { ok: false, kind: "sign-in-needed" },
    { ok: false, kind: "other" },
    { ok: true, status: 200, body: {} },
];

// Issues of up to four repositories, some with more than one request's worth.
function sprint(random: Random): LiveIssue[] {
    return Array.from({ length: 1 + random(4) }, (_, r) => Array.from({ length: 1 + random(chanceOfMany(random)) }, (_, n) => issue(r * 1000 + n, `acme/r${r}`))).flat();
}
const chanceOfMany = (random: Random): number => (random(3) === 0 ? 120 : 5);

const answered = (request: GitHubRequest): GitHubResult => {
    const ids: string[] = (request.body as { issues: string[] }).issues;
    // Every second issue has an update.
    return { ok: true, status: 200, body: { issues: ids.filter((id) => Number(id.slice(2)) % 2 === 0).map((id) => ({ issue: id, day: "2026-11-19", entries: [{ login: "ada", words: `words of ${id}`, blocked: false, noChange: false }] })) } };
};
const repoOf = (request: GitHubRequest): string => {
    const { owner, name } = request.body as { owner: string; name: string };
    return `${owner}/${name}`;
};

describe("a sprint that spans repositories", () => {
    it("marks every issue of a refused repository and keeps every other update (393:G15, 393:G16)", async () => {
        for (let seed = 1; seed <= 200; seed++) {
            const random: Random = seeded(seed);
            const issues: LiveIssue[] = sprint(random);
            const refused: Set<string> = new Set([...new Set(issues.map((i) => i.repo))].filter(() => random(2) === 0));
            // A role can change between two requests, so one refusal is enough to mark the repository.
            const seen: Set<string> = new Set();
            const got: SprintUpdates | null = await loadUpdates(
                {
                    request: async (request) => {
                        const repo: string = repoOf(request);
                        const first: boolean = !seen.has(repo);
                        seen.add(repo);
                        return refused.has(repo) && (first || random(2) === 0) ? NOT_MEMBER : answered(request);
                    },
                },
                issues,
                "2026-11-20",
            );
            for (const i of issues) {
                const update = got!.get(i.id);
                if (refused.has(i.repo)) {
                    expect(update, `seed ${seed}, issue ${i.number}`).toBe(NOT_SHOWN);
                } else {
                    expect(update === undefined || update === NOT_SHOWN ? update : update.entries[0]!.words, `seed ${seed}, issue ${i.number}`).toBe(i.number % 2 === 0 ? `words of ${i.id}` : undefined);
                }
            }
        }
    });

    it("answers no update when any request fails for another reason, whatever was refused elsewhere (393:G17)", async () => {
        for (let seed = 1; seed <= 200; seed++) {
            const random: Random = seeded(seed);
            const issues: LiveIssue[] = sprint(random);
            const requests: GitHubRequest[] = [];
            await loadUpdates({ request: async (request) => (requests.push(request), answered(request)) }, issues, "2026-11-20");
            const failing: number = random(requests.length);
            const failure: GitHubResult = FAILURES[random(FAILURES.length)]!;
            let at: number = 0;
            const got: SprintUpdates | null = await loadUpdates(
                { request: async (request) => (at++ === failing ? failure : random(2) === 0 ? NOT_MEMBER : answered(request)) },
                issues,
                "2026-11-20",
            );
            expect(got, `seed ${seed}`).toBeNull();
        }
    });
});
