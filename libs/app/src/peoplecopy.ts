// The copy of a repository's people and teams, kept in the lead's browser so the owner menu opens
// at once (epic #265, story #281, D6 to D10). The page reads GitHub itself, with the lead's own
// token. Raiden's backend never sees the list, and the copy is never a record of Raiden's own.
import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { GitHubGateway } from "./gateway.ts";
import { graphql, isRecord, LoadFailed, type BacklogCause } from "./backlogload.ts";
import type { Repo } from "./repo.tsx";
import type { SavedCopyStore } from "./savedcopy.ts";

// One person or team. The handle is GitHub's own form: a login, or org/team-slug.
export interface PeopleEntry {
    kind: "person" | "team";
    id: number;
    handle: string;
    // A full name or team name. Empty when GitHub holds none.
    name: string;
}

// What is stored for one person and repository. The shape version lets a later release drop a
// copy it cannot read; the build stamp of the Grooming copy is not used, so a release keeps a valid copy (D8).
export interface PeopleCopy {
    v: 1;
    login: string;
    repo: string;
    readAt: number;
    usedAt: number;
    // GitHub refused the teams read, for example before the organization owner approves (D7).
    teamsMissing: boolean;
    entries: PeopleEntry[];
}

export const PEOPLE_SHAPE: 1 = 1;
export const PEOPLE_DAY: number = 24 * 60 * 60 * 1000;
export const PEOPLE_EXPIRY: number = 30 * PEOPLE_DAY;
export const MAX_PEOPLE_COPIES: number = 5;
const PAGE: number = 100;
// A guard against a read that never ends.
const MAX_PAGES: number = 200;

// The host supplies the store, in a database of its own (D8). The build stamp is not read.
export type PeopleStore = SavedCopyStore;

export const PeopleStoreContext = createContext<PeopleStore | undefined>(undefined);
export function usePeopleStore(): PeopleStore | undefined {
    return useContext(PeopleStoreContext);
}

export const peopleKey = (login: string, repo: Repo): string => JSON.stringify([login, repo.owner, repo.name, repo.url]);

export type Freshness = "fresh" | "ageing" | "expired";

// Less than a day old is fresh, a day to 30 days is ageing, more than 30 days is expired (D9).
export function freshness(ageMs: number): Freshness {
    if (ageMs < PEOPLE_DAY) {
        return "fresh";
    }
    return ageMs <= PEOPLE_EXPIRY ? "ageing" : "expired";
}

export interface PeopleDeps {
    store: PeopleStore;
    gateway: GitHubGateway;
    now?: () => number;
}

export type PeopleLoad =
    // `background` is set when GitHub is asked after the copy answered. It settles with the new
    // copy, or null when the read did not replace the copy.
    | { ok: true; copy: PeopleCopy; background?: Promise<PeopleCopy | null> }
    | { ok: false; cause: BacklogCause };

export type PeopleRefresh = { ok: true; copy: PeopleCopy } | { ok: false; cause: BacklogCause };

const PEOPLE_QUERY: string = `query People($owner: String!, $name: String!, $cursor: String) {
  repository(owner: $owner, name: $name) {
    owner { __typename }
    collaborators(first: ${PAGE}, after: $cursor) {
      pageInfo { hasNextPage endCursor }
      nodes { databaseId login name }
    }
  }
}`;

const TEAMS_QUERY: string = `query Teams($org: String!, $repo: String!, $cursor: String) {
  organization(login: $org) {
    teams(first: ${PAGE}, after: $cursor) {
      pageInfo { hasNextPage endCursor }
      nodes {
        databaseId slug name
        repositories(first: ${PAGE}, query: $repo) {
          pageInfo { hasNextPage }
          nodes { nameWithOwner }
        }
      }
    }
  }
}`;

const text = (value: unknown): string => (typeof value === "string" ? value : "");

function pageOf(value: unknown): { nodes: unknown[]; next: string | null } {
    if (!isRecord(value) || !Array.isArray(value.nodes) || !isRecord(value.pageInfo)) {
        throw new LoadFailed("other");
    }
    const more: boolean = value.pageInfo.hasNextPage === true;
    if (more && typeof value.pageInfo.endCursor !== "string") {
        throw new LoadFailed("other");
    }
    return { nodes: value.nodes, next: more ? (value.pageInfo.endCursor as string) : null };
}

// Reads every page. A page that is missing, or a read that does not end, fails the whole read.
async function everyPage(read: (cursor: string | null) => Promise<{ nodes: unknown[]; next: string | null }>): Promise<unknown[]> {
    const all: unknown[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < MAX_PAGES; i++) {
        const page = await read(cursor);
        all.push(...page.nodes);
        if (page.next === null) {
            return all;
        }
        cursor = page.next;
    }
    throw new LoadFailed("other");
}

// GitHub refused the teams read: no permission, or no such organization for this token.
const teamsRefused = (e: Record<string, unknown>): boolean =>
    Array.isArray(e.path) && e.path[0] === "organization" && (e.type === "FORBIDDEN" || e.type === "INSUFFICIENT_SCOPES" || e.type === "NOT_FOUND");

async function readTeamsCombined(gateway: GitHubGateway, repo: Repo): Promise<PeopleEntry[] | "refused"> {
    const slug = `${repo.owner}/${repo.name}`.toLowerCase();
    const teams: PeopleEntry[] = [];
    const unsure: Array<{ id: number; slug: string; name: string }> = [];
    let refused: boolean = false;
    await everyPage(async (cursor) => {
        const { data, errors } = await graphql(gateway, TEAMS_QUERY, { org: repo.owner, repo: repo.name, cursor }, teamsRefused);
        if (errors.length > 0 || data.organization === null) {
            refused = true;
            return { nodes: [], next: null };
        }
        const org: unknown = data.organization;
        if (!isRecord(org)) {
            throw new LoadFailed("other");
        }
        const page = pageOf(org.teams);
        for (const node of page.nodes) {
            if (!isRecord(node) || typeof node.databaseId !== "number" || typeof node.slug !== "string" || !isRecord(node.repositories)) {
                throw new LoadFailed("other");
            }
            const found = Array.isArray(node.repositories.nodes) ? node.repositories.nodes : null;
            if (found === null || !isRecord(node.repositories.pageInfo)) {
                throw new LoadFailed("other");
            }
            const has: boolean = found.some((r) => isRecord(r) && typeof r.nameWithOwner === "string" && r.nameWithOwner.toLowerCase() === slug);
            if (has) {
                teams.push({ kind: "team", id: node.databaseId, handle: `${repo.owner}/${node.slug}`, name: text(node.name) });
            } else if (node.repositories.pageInfo.hasNextPage === true) {
                // Too many repositories matched the search to tell, so this team is checked on its own.
                unsure.push({ id: node.databaseId, slug: node.slug, name: text(node.name) });
            }
        }
        return page;
    });
    if (refused) {
        return "refused";
    }
    for (const t of unsure) {
        if (await teamHasRepo(gateway, repo, t.slug)) {
            teams.push({ kind: "team", id: t.id, handle: `${repo.owner}/${t.slug}`, name: t.name });
        }
    }
    return teams;
}

// One team's access to the repository: 204 means yes, a refusal or "not found" means no.
async function teamHasRepo(gateway: GitHubGateway, repo: Repo, slug: string): Promise<boolean> {
    const result = await safeRequest(gateway, { path: `/orgs/${repo.owner}/teams/${slug}/repos/${repo.owner}/${repo.name}` });
    if (result.ok) {
        return true;
    }
    if (result.kind === "permission") {
        return false;
    }
    throw new LoadFailed(causeOf(result.kind));
}

async function safeRequest(gateway: GitHubGateway, request: Parameters<GitHubGateway["request"]>[0]) {
    try {
        return await gateway.request(request);
    } catch {
        throw new LoadFailed("other");
    }
}

function causeOf(kind: string): BacklogCause {
    return kind === "sign-in-needed" ? "signed-out" : kind === "rate-limit" ? "rate-limit" : kind === "permission" ? "cannot-read" : "other";
}

// R3's fallback: the organization's teams in pages, and one access check for each.
async function readTeamsEach(gateway: GitHubGateway, repo: Repo): Promise<PeopleEntry[] | "refused"> {
    const teams: PeopleEntry[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
        const result = await safeRequest(gateway, { path: `/orgs/${repo.owner}/teams`, query: { per_page: String(PAGE), page: String(page) } });
        if (!result.ok) {
            if (result.kind === "permission") {
                return "refused";
            }
            throw new LoadFailed(causeOf(result.kind));
        }
        if (!Array.isArray(result.body)) {
            throw new LoadFailed("other");
        }
        for (const t of result.body) {
            if (!isRecord(t) || typeof t.id !== "number" || typeof t.slug !== "string") {
                throw new LoadFailed("other");
            }
            if (await teamHasRepo(gateway, repo, t.slug)) {
                teams.push({ kind: "team", id: t.id, handle: `${repo.owner}/${t.slug}`, name: text(t.name) });
            }
        }
        if (result.body.length < PAGE) {
            return teams;
        }
    }
    throw new LoadFailed("other");
}

async function readTeams(gateway: GitHubGateway, repo: Repo): Promise<PeopleEntry[] | "refused"> {
    try {
        return await readTeamsCombined(gateway, repo);
    } catch (error) {
        if (!(error instanceof LoadFailed)) {
            throw error;
        }
        if (error.cause === "cannot-read") {
            return "refused";
        }
        if (error.cause !== "other") {
            throw error;
        }
        return readTeamsEach(gateway, repo);
    }
}

// One complete read: the collaborators, then, for an organization's repository, its teams.
async function readPeople(gateway: GitHubGateway, repo: Repo): Promise<{ entries: PeopleEntry[]; teamsMissing: boolean }> {
    let ownerType: string = "";
    const nodes: unknown[] = await everyPage(async (cursor) => {
        const { data } = await graphql(gateway, PEOPLE_QUERY, { owner: repo.owner, name: repo.name, cursor });
        const repository: unknown = data.repository;
        if (!isRecord(repository) || !isRecord(repository.owner)) {
            throw new LoadFailed("cannot-read");
        }
        ownerType = text(repository.owner.__typename);
        return pageOf(repository.collaborators);
    });
    const entries: PeopleEntry[] = [];
    for (const node of nodes) {
        if (!isRecord(node) || typeof node.databaseId !== "number" || typeof node.login !== "string") {
            throw new LoadFailed("other");
        }
        entries.push({ kind: "person", id: node.databaseId, handle: node.login, name: text(node.name) });
    }
    if (ownerType !== "Organization") {
        return { entries, teamsMissing: false };
    }
    const teams: PeopleEntry[] | "refused" = await readTeams(gateway, repo);
    if (teams === "refused") {
        return { entries, teamsMissing: true };
    }
    // Teams come first, as the menu lists them.
    return { entries: [...teams, ...entries], teamsMissing: false };
}

function usable(value: unknown, key: string): value is PeopleCopy {
    if (!isRecord(value) || value.v !== PEOPLE_SHAPE || typeof value.readAt !== "number" || typeof value.usedAt !== "number") {
        return false;
    }
    if (typeof value.teamsMissing !== "boolean" || !Array.isArray(value.entries) || value.repo !== key || typeof value.login !== "string") {
        return false;
    }
    if (JSON.stringify([value.login, ...(JSON.parse(key) as string[]).slice(1)]) !== key) {
        return false;
    }
    return value.entries.every(
        (e) => isRecord(e) && (e.kind === "person" || e.kind === "team") && typeof e.id === "number" && typeof e.handle === "string" && typeof e.name === "string",
    );
}

// The stored copy, or null. A copy that cannot be read, or has an older shape, is deleted.
async function stored(store: PeopleStore, key: string): Promise<PeopleCopy | null> {
    try {
        const raw: unknown = await store.get(key);
        if (raw === undefined) {
            return null;
        }
        if (!usable(raw, key)) {
            await store.delete(key).catch(() => undefined);
            return null;
        }
        return raw;
    } catch {
        return null;
    }
}

const isRecent = (a: unknown): number => (isRecord(a) && typeof a.usedAt === "number" ? a.usedAt : -1);

// Saves a complete copy, then keeps only the five most recently used. A full or blocked store is ignored.
async function save(store: PeopleStore, copy: PeopleCopy): Promise<void> {
    try {
        await store.put(copy.repo, copy);
        const used: Array<[string, number]> = [];
        for (const other of await store.keys()) {
            used.push([other, isRecent(await store.get(other))]);
        }
        used.sort((a, b) => b[1] - a[1]);
        for (const [old] of used.slice(MAX_PEOPLE_COPIES)) {
            await store.delete(old);
        }
    } catch {
        // Storage is missing, blocked or full: the list still answers from GitHub.
    }
}

// Only one read per repository runs at a time, and a second asker waits for the first (D9).
const reads: WeakMap<PeopleStore, Map<string, Promise<ReadOutcome>>> = new WeakMap();
type ReadOutcome = { ok: true; copy: PeopleCopy; replaced: boolean } | { ok: false; cause: BacklogCause };

function singleRead(deps: PeopleDeps, login: string, repo: Repo): Promise<ReadOutcome> {
    const key: string = peopleKey(login, repo);
    const open: Map<string, Promise<ReadOutcome>> = reads.get(deps.store) ?? new Map();
    reads.set(deps.store, open);
    const running: Promise<ReadOutcome> | undefined = open.get(key);
    if (running) {
        return running;
    }
    const run = async (): Promise<ReadOutcome> => {
        try {
            const read = await readPeople(deps.gateway, repo);
            const now: number = (deps.now ?? Date.now)();
            const old: PeopleCopy | null = await stored(deps.store, key);
            const copy: PeopleCopy = { v: PEOPLE_SHAPE, login, repo: key, readAt: now, usedAt: now, teamsMissing: read.teamsMissing, entries: read.entries };
            // A refused teams read must not wipe the teams of a copy that has them (G25).
            if (read.teamsMissing && old !== null && !old.teamsMissing && freshness(now - old.readAt) !== "expired") {
                return { ok: false, cause: "cannot-read" };
            }
            await save(deps.store, copy);
            return { ok: true, copy, replaced: true };
        } catch (error) {
            return { ok: false, cause: error instanceof LoadFailed ? error.cause : "other" };
        }
    };
    const promise: Promise<ReadOutcome> = run().finally(() => open.delete(key));
    open.set(key, promise);
    return promise;
}

// The list of people and teams for this person and repository. A fresh copy answers alone. An
// ageing copy, or one marked teams-missing, answers at once and GitHub is asked in the background.
// An expired copy is dropped and the answer waits for GitHub (D9).
export async function loadPeople(deps: PeopleDeps, login: string, repo: Repo): Promise<PeopleLoad> {
    const key: string = peopleKey(login, repo);
    const now: number = (deps.now ?? Date.now)();
    const copy: PeopleCopy | null = await stored(deps.store, key);
    if (copy !== null) {
        const age: Freshness = freshness(now - copy.readAt);
        if (age === "expired") {
            await deps.store.delete(key).catch(() => undefined);
            return settled(await singleRead(deps, login, repo));
        }
        // A copy that answers counts as used, so the five kept are the five most recently used (D8),
        // as the Grooming copy's opened time is updated on use. A read already running saves its own
        // copy, so this older copy must not overwrite it.
        if (!reads.get(deps.store)?.has(key)) {
            await deps.store.put(key, { ...copy, usedAt: now }).catch(() => undefined);
        }
        if (age === "fresh" && !copy.teamsMissing) {
            return { ok: true, copy };
        } else {
            const background: Promise<PeopleCopy | null> = singleRead(deps, login, repo).then((r) => (r.ok ? r.copy : null));
            return { ok: true, copy, background };
        }
    }
    return settled(await singleRead(deps, login, repo));
}

const settled = (read: ReadOutcome): PeopleLoad => (read.ok ? { ok: true, copy: read.copy } : read);

// Refresh now: a read whatever the copy's age. The copy is replaced only by a complete answer.
export async function refreshPeople(deps: PeopleDeps, login: string, repo: Repo): Promise<PeopleRefresh> {
    const read: ReadOutcome = await singleRead(deps, login, repo);
    return read.ok ? { ok: true, copy: read.copy } : read;
}

// The saved copy for this person and repository, or null. It reads the browser's store only: no
// request to GitHub or to Raiden's backend, and nothing is written or deleted (epic #265, D2, G4).
export async function peekPeople(store: PeopleStore, login: string, repo: Repo): Promise<PeopleCopy | null> {
    try {
        const raw: unknown = await store.get(peopleKey(login, repo));
        return usable(raw, peopleKey(login, repo)) ? raw : null;
    } catch {
        return null;
    }
}
