import type { GitHubFailureKind, GitHubResult } from "@raiden/shared";
import type { GitHubGateway } from "./gateway.ts";
import { issueKind, type WorkItemKind } from "./workitemicon.tsx";

// The shown issue's relations, read apart from the issue and its sub-issues so each can fail on its
// own (epic #296, D3).
const RELATIONS: string = `query IssueRelations($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    issue(number: $number) {
      parent { number title url repository { nameWithOwner } issueType { name } labels(first: 50) { nodes { name } } }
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

// `hidden` says GitHub refused the parent to this lead.
export type RelationsRead = { status: "done"; parent: ParentRef | null; hidden: boolean } | { status: "failed"; kind: GitHubFailureKind };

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

const REFUSED: string[] = ["FORBIDDEN", "NOT_FOUND"];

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
        // Refused at the parent: the rest of the answer stands. Refused higher up: there is none.
        if (path[2] !== "parent") {
            return failed("permission");
        }
        hidden = true;
    }
    const issue: Fields | null = fields(fields(fields(body?.data)?.repository)?.issue);
    if (hidden) {
        return { status: "done", parent: null, hidden: true };
    }
    if (!issue || issue.parent === undefined) {
        return failed("other");
    }
    if (issue.parent === null) {
        return { status: "done", parent: null, hidden: false };
    }
    const parent: ParentRef | null = readParent(issue.parent);
    return parent ? { status: "done", parent, hidden: false } : failed("other");
}

export function loadRelations(gateway: GitHubGateway, repo: string, num: number): Promise<RelationsRead> {
    const [owner, name] = repo.split("/");
    return gateway.request({ path: "/graphql", method: "POST", body: { query: RELATIONS, variables: { owner, name, number: num } } }).then(
        readRelations,
        (): RelationsRead => ({ status: "failed", kind: "network" }),
    );
}
