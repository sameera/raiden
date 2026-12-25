// The updates read (epic #363, story #385, D7). The page asks Raiden's backend for the saved updates
// of the issues it lists, one request for each repository and at most 50 issues in each. It sends
// issue identities and the lead's date, and no title. The answer counts only when every request
// succeeded and could be read.
import type { GitHubResult } from "@raiden/shared";
import type { GitHubGateway } from "./gateway.ts";
import { isRecord, type LiveIssue } from "./backlogload.ts";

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

async function readBatch(gateway: GitHubGateway, repo: string, issues: string[], today: string): Promise<[string, IssueUpdates][]> {
    const [owner, name] = repo.split("/");
    const result: GitHubResult = await gateway.request({ to: "backend", path: UPDATES_PATH, method: "POST", body: { owner, name, issues, today } });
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

// The updates by issue identity, or null when they could not all be read.
export async function loadUpdates(gateway: GitHubGateway, issues: LiveIssue[], today: string): Promise<Map<string, IssueUpdates> | null> {
    const repos: Map<string, string[]> = new Map();
    for (const issue of issues) {
        repos.set(issue.repo, [...(repos.get(issue.repo) ?? []), issue.id]);
    }
    const requests: Promise<[string, IssueUpdates][]>[] = [];
    try {
        for (const [repo, ids] of repos) {
            for (let at = 0; at < ids.length; at += BATCH) {
                requests.push(readBatch(gateway, repo, ids.slice(at, at + BATCH), today));
            }
        }
        return new Map((await Promise.all(requests)).flat());
    } catch {
        return null;
    }
}
