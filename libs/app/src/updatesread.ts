// The updates read (epic #363, story #385, D7). The page asks Raiden's backend for the saved updates
// of the issues it lists, one request for each repository and at most 50 issues in each. It sends
// issue identities and the lead's date, and no title. A repository that refuses the person as not a
// member answers NOT_SHOWN for each of its issues (epic #393, D4). Apart from that, the answer counts
// only when every request succeeded and could be read.
import type { GitHubResult } from "@raiden/shared";
import type { GitHubGateway } from "./gateway.ts";
import { isRecord, type LiveIssue } from "./backlogload.ts";
import { causeOf, type SyncCause } from "./groomingsync.ts";
import type { Repo } from "./repo.tsx";

export const UPDATES_PATH: string = "/updates/read";
const BATCH: number = 50;

export interface UpdateEntry {
    login: string;
    words: string;
    blocked: boolean;
    noChange: boolean;
    savedAt?: string;
    savedDay?: string; // Original legacy date when D8 folded it into today.
}

export interface UpdateDay {
    // A calendar date, "YYYY-MM-DD". An update dated a day or two ahead shows as today's (D8).
    day: string;
    entries: UpdateEntry[];
}

// An issue's latest day, and its last change when every entry of the latest day is no change (D9).
export interface IssueUpdates extends UpdateDay {
    lastChange?: UpdateDay;
}

// The answer for an issue of a public repository where the person is not a member.
export const NOT_SHOWN = "not-shown";

// The sprint's updates by issue identity. An issue with no saved update has no entry.
export type SprintUpdates = Map<string, IssueUpdates | typeof NOT_SHOWN>;

function readEntry(value: unknown): UpdateEntry {
    if (!isRecord(value) || typeof value.login !== "string" || typeof value.words !== "string" || typeof value.blocked !== "boolean" || typeof value.noChange !== "boolean") {
        throw new Error("unreadable updates");
    }
    const { savedAt, savedDay } = value;
    if (savedAt !== undefined && (typeof savedAt !== "string" || !Number.isFinite(Date.parse(savedAt)))) {
        throw new Error("unreadable save time");
    }
    if (savedDay !== undefined && (typeof savedDay !== "string" || !validDay(savedDay))) {
        throw new Error("unreadable save date");
    }
    return { savedAt, savedDay, login: value.login, words: value.words, blocked: value.blocked, noChange: value.noChange };
}

function validDay(day: string): boolean {
    const date = new Date(day + "T00:00:00Z");
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

function readDay(value: unknown): UpdateDay {
    if (!isRecord(value) || typeof value.day !== "string" || !validDay(value.day) || !Array.isArray(value.entries) || value.entries.length === 0) {
        throw new Error("unreadable updates");
    }
    return { day: value.day, entries: value.entries.map(readEntry) };
}

function askUpdates(gateway: GitHubGateway, owner: string, name: string, issues: string[], today: string): Promise<GitHubResult> {
    return gateway.request({ to: "backend", path: UPDATES_PATH, method: "POST", body: { owner, name, issues, today } });
}

const notMember = (result: GitHubResult): boolean => !result.ok && result.reason === "not-a-member";

// Whether the person may read the repository's updates: null when they may, or why that is not so.
// It is an updates read that names no issue, so the backend's one rule answers it (epic #393, D3).
export async function askAccess(gateway: GitHubGateway, repo: Repo, today: string): Promise<SyncCause | "not-a-member" | null> {
    let result: GitHubResult;
    try {
        result = await askUpdates(gateway, repo.owner, repo.name, [], today);
    } catch {
        return "backend-unavailable";
    }
    if (!result.ok) {
        return notMember(result) ? "not-a-member" : causeOf(result);
    }
    return isRecord(result.body) && Array.isArray(result.body.issues) ? null : "other";
}

async function readBatch(gateway: GitHubGateway, repo: string, issues: string[], today: string): Promise<[string, IssueUpdates][] | typeof NOT_SHOWN> {
    const [owner, name] = repo.split("/") as [string, string];
    const result: GitHubResult = await askUpdates(gateway, owner, name, issues, today);
    if (notMember(result)) {
        return NOT_SHOWN;
    }
    if (!result.ok || !isRecord(result.body) || !Array.isArray(result.body.issues)) {
        throw new Error("updates not read");
    }
    return result.body.issues.map((value: unknown): [string, IssueUpdates] => {
        if (!isRecord(value) || typeof value.issue !== "string" || !issues.includes(value.issue)) {
            throw new Error("unreadable updates");
        }
        const latest: UpdateDay = readDay(value);
        return [value.issue, value.lastChange === undefined ? latest : { ...latest, lastChange: readDay(value.lastChange) }];
    });
}

// One repository's updates. One refused request is enough to show none of them.
async function readRepo(gateway: GitHubGateway, repo: string, ids: string[], today: string): Promise<[string, IssueUpdates | typeof NOT_SHOWN][]> {
    const requests: Promise<[string, IssueUpdates][] | typeof NOT_SHOWN>[] = [];
    for (let at = 0; at < ids.length; at += BATCH) {
        requests.push(readBatch(gateway, repo, ids.slice(at, at + BATCH), today));
    }
    const answers = await Promise.all(requests);
    return answers.includes(NOT_SHOWN) ? ids.map((id) => [id, NOT_SHOWN]) : (answers as [string, IssueUpdates][][]).flat();
}

// The updates by issue identity, or null when a request failed for any reason but NOT_SHOWN's.
export async function loadUpdates(gateway: GitHubGateway, issues: LiveIssue[], today: string): Promise<SprintUpdates | null> {
    const repos: Map<string, string[]> = new Map();
    for (const issue of issues) {
        repos.set(issue.repo, [...(repos.get(issue.repo) ?? []), issue.id]);
    }
    try {
        return new Map((await Promise.all([...repos].map(([repo, ids]) => readRepo(gateway, repo, ids, today)))).flat());
    } catch {
        return null;
    }
}
