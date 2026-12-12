import type { GitHubFailureKind, GitHubResult } from "@raiden/shared";
import type { GitHubGateway } from "./gateway.ts";
import { issueKind, type WorkItemKind } from "./workitemicon.tsx";

// The fields of one related issue.
const FIELDS: string = "number title url state repository { nameWithOwner } issueType { name } labels(first: 50) { nodes { name } }";

// The shown issue's relations, read apart from the issue and its sub-issues so each can fail on its
// own (epic #296, D3).
const RELATIONS: string = `query IssueRelations($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    issue(number: $number) {
      parent { ${FIELDS} }
      issueDependenciesSummary { blockedBy totalBlockedBy }
      blockedBy(first: 50) { totalCount nodes { ${FIELDS} issueDependenciesSummary { blockedBy } blockedBy(first: 20) { totalCount nodes { ${FIELDS} } } } }
      blocking(first: 50) { totalCount nodes { ${FIELDS} } }
    }
  }
}`;

export interface ParentRef {
    repo: string;
    num: number;
    title: string;
    href: string;
    kind: WorkItemKind | null;
}

export interface Related extends ParentRef {
    state: "open" | "closed";
}

export interface Blocker extends Related {
    // The listed blockers of this blocker, open or closed, and GitHub's counts of them.
    blockers: Related[];
    blockersTotal: number;
    openBlockers: number;
}

export interface Dependencies {
    blockedBy: Blocker[];
    blocking: Related[];
    // GitHub's totals, which can exceed what is listed.
    blockedByTotal: number;
    blockingTotal: number;
    openBlockers: number;
}

// `hidden` says GitHub refused the parent to this lead. No `dependencies` means GitHub gave none.
export type RelationsRead = { status: "done"; parent: ParentRef | null; hidden: boolean; dependencies?: Dependencies } | { status: "failed"; kind: GitHubFailureKind };

export type ParentState = { status: "loading" } | { status: "failed"; kind: GitHubFailureKind } | { status: "hidden" } | { status: "none" } | { status: "link"; parent: ParentRef };

// A read not answered yet is null. `named` says the issue read names a parent: GitHub can answer
// no parent, with no error, for one the lead cannot read.
export function parentState(read: RelationsRead | null, named: boolean): ParentState {
    if (read === null) {
        return { status: "loading" };
    }
    if (read.status === "failed") {
        return read;
    }
    if (read.parent) {
        return { status: "link", parent: read.parent };
    }
    return { status: read.hidden || named ? "hidden" : "none" };
}

type Fields = Record<string, unknown>;

function fields(value: unknown): Fields | null {
    return typeof value === "object" && value !== null ? (value as Fields) : null;
}

function readParent(value: unknown): ParentRef | null {
    const p: Fields | null = fields(value);
    const repo: unknown = fields(p?.repository)?.nameWithOwner;
    if (!p || typeof p.number !== "number" || typeof p.title !== "string" || typeof p.url !== "string" || !p.url.startsWith("https://") || typeof repo !== "string") {
        return null;
    }
    return { repo, num: p.number, title: p.title, href: p.url, kind: issueKind(p.issueType, fields(p.labels)?.nodes) };
}

function readRelated(value: unknown): Related | null {
    const ref: ParentRef | null = readParent(value);
    const state: unknown = fields(value)?.state;
    return ref && (state === "OPEN" || state === "CLOSED") ? { ...ref, state: state === "OPEN" ? "open" : "closed" } : null;
}

// One side's listed issues and GitHub's count of them. A node the lead cannot read is left out.
function readSide<T>(value: unknown, read: (node: unknown) => T | null): { listed: T[]; total: number } | null {
    const side: Fields | null = fields(value);
    if (!side || typeof side.totalCount !== "number" || !Array.isArray(side.nodes)) {
        return null;
    }
    const listed: T[] = (side.nodes as unknown[]).map(read).filter((x): x is T => x !== null);
    return { listed, total: Math.max(side.totalCount, listed.length) };
}

const openCount = (issues: Related[], counted: unknown): number => Math.max(typeof counted === "number" ? counted : 0, issues.filter((i) => i.state === "open").length);

function readBlocker(value: unknown): Blocker | null {
    const issue: Related | null = readRelated(value);
    if (!issue) {
        return null;
    }
    const own = readSide(fields(value)?.blockedBy, readRelated);
    return { ...issue, blockers: own?.listed ?? [], blockersTotal: own?.total ?? 0, openBlockers: openCount(own?.listed ?? [], fields(fields(value)?.issueDependenciesSummary)?.blockedBy) };
}

function readDependencies(issue: Fields): Dependencies | undefined {
    const summary: Fields | null = fields(issue.issueDependenciesSummary);
    const blockedBy = readSide(issue.blockedBy, readBlocker);
    const blocking = readSide(issue.blocking, readRelated);
    if (!summary || typeof summary.blockedBy !== "number" || typeof summary.totalBlockedBy !== "number" || !blockedBy || !blocking) {
        return undefined;
    }
    return {
        blockedBy: blockedBy.listed,
        blocking: blocking.listed,
        blockedByTotal: Math.max(blockedBy.total, summary.totalBlockedBy),
        blockingTotal: blocking.total,
        openBlockers: openCount(blockedBy.listed, summary.blockedBy),
    };
}

const REFUSED: string[] = ["FORBIDDEN", "NOT_FOUND"];
const SIDES: unknown[] = ["blockedBy", "blocking"];

export function readRelations(result: GitHubResult): RelationsRead {
    const failed = (kind: GitHubFailureKind): RelationsRead => ({ status: "failed", kind });
    if (!result.ok) {
        return failed(result.kind);
    }
    const body: Fields | null = fields(result.body);
    const errors: (Fields | null)[] = Array.isArray(body?.errors) ? (body.errors as unknown[]).map(fields) : [];
    if (errors.some((e) => e?.type === "RATE_LIMITED")) {
        return failed("rate-limit");
    }
    let hidden: boolean = false;
    for (const e of errors) {
        const path: unknown[] = Array.isArray(e?.path) ? e.path : [];
        if (!REFUSED.includes(e?.type as string)) {
            return failed("other");
        }
        // Refused at the parent or at one dependency: the rest of the answer stands. Refused higher
        // up: there is none.
        if (path[2] === "parent") {
            hidden = true;
        } else if (!SIDES.includes(path[2]) || path[3] !== "nodes") {
            return failed("permission");
        }
    }
    const issue: Fields | null = fields(fields(fields(body?.data)?.repository)?.issue);
    const dependencies: Dependencies | undefined = issue ? readDependencies(issue) : undefined;
    if (hidden) {
        return { status: "done", parent: null, hidden: true, dependencies };
    }
    if (!issue || issue.parent === undefined) {
        return failed("other");
    }
    if (issue.parent === null) {
        return { status: "done", parent: null, hidden: false, dependencies };
    }
    const parent: ParentRef | null = readParent(issue.parent);
    return parent ? { status: "done", parent, hidden: false, dependencies } : failed("other");
}

export function loadRelations(gateway: GitHubGateway, repo: string, num: number): Promise<RelationsRead> {
    const [owner, name] = repo.split("/");
    return gateway.request({ path: "/graphql", method: "POST", body: { query: RELATIONS, variables: { owner, name, number: num } } }).then(
        readRelations,
        (): RelationsRead => ({ status: "failed", kind: "network" }),
    );
}
