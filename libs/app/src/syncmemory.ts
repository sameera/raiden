import { useEffect, useState } from "preact/hooks";
import type { PreferenceStore } from "./mount.tsx";
import type { Repo } from "./repo.tsx";
import type { SyncSource } from "./groomingsync.ts";
import type { LiveSource } from "./livebacklog.tsx";

export const REMEMBERED_SYNC: string = "groomingSync";

// What the last good Grooming sync named for the backlog: the project the backlog lists (null for
// the repository search) and the sync source. Only identities and the field name. Never an issue
// title or any other issue data: titles stay in page memory.
export interface BacklogHint {
    backlogProject: string | null;
    source: SyncSource | null;
}

// The stored shape: the hint, plus the login of the person and the repository it was read for. The
// repository is its owner, its name and the origin of its address, kept apart so that no
// "owner/name" text is stored.
export interface RememberedSync extends BacklogHint {
    login: string;
    owner: string;
    name: string;
    host: string;
}

function hostOf(repo: Repo): string | null {
    try {
        return new URL(repo.url).origin;
    } catch {
        return null;
    }
}

// Two sources are the same when their identities and field name are the same.
export function sameSource(a: SyncSource | null | undefined, b: SyncSource | null | undefined): boolean {
    if (!a || !b) {
        return false;
    }
    return a.project === b.project && a.field === b.field && a.fieldName === b.fieldName;
}

export function sameHint(a: BacklogHint, b: BacklogHint): boolean {
    const sameProject: boolean = a.backlogProject === b.backlogProject;
    const bothNoSource: boolean = a.source === null && b.source === null;
    return sameProject && (bothNoSource || sameSource(a.source, b.source));
}

function text(value: unknown): value is string {
    return typeof value === "string" && value !== "";
}

// A source with only its three known fields.
function cleanSource(source: SyncSource): SyncSource {
    return source.fieldName === undefined
        ? { project: source.project, field: source.field }
        : { project: source.project, field: source.field, fieldName: source.fieldName };
}

// The remembered hint, if this person wrote it for this repository and its shape is whole.
export function readRememberedSync(value: unknown, login: string, repo: Repo): BacklogHint | null {
    if (typeof value !== "object" || value === null) {
        return null;
    }
    const v = value as Record<string, unknown>;
    if (v.login !== login || v.owner !== repo.owner || v.name !== repo.name || v.host !== hostOf(repo)) {
        return null;
    }
    if (v.backlogProject !== null && !text(v.backlogProject)) {
        return null;
    }
    let source: SyncSource | null = null;
    if (v.source !== null) {
        const s = v.source as Record<string, unknown> | undefined;
        if (typeof s !== "object" || s === null || !text(s.project) || !text(s.field) || (s.fieldName !== undefined && !text(s.fieldName))) {
            return null;
        }
        source = cleanSource({ project: s.project, field: s.field, fieldName: s.fieldName as string | undefined });
    }
    return { backlogProject: v.backlogProject, source };
}

export function writeRememberedSync(prefs: PreferenceStore | undefined, login: string, repo: Repo, hint: BacklogHint): void {
    const host: string | null = hostOf(repo);
    if (host === null) {
        return;
    }
    const value: RememberedSync = {
        login,
        owner: repo.owner,
        name: repo.name,
        host,
        backlogProject: hint.backlogProject,
        source: hint.source === null ? null : cleanSource(hint.source),
    };
    void prefs?.set(REMEMBERED_SYNC, value);
}

// The remembered hint for this person and repository, read from the store on each new load. An
// answer read for anything else reads as null, so a stale hint never starts a read.
export function useRememberedSync(live: LiveSource, repo: Repo | null, attempt: number): BacklogHint | null {
    const key: string = JSON.stringify([live.login, repo?.owner, repo?.name, repo?.url, attempt]);
    const [state, setState] = useState<{ key: string; hint: BacklogHint | null } | null>(null);
    useEffect(() => {
        if (!repo || !live.prefs) {
            return;
        }
        let active = true;
        void live.prefs.get(REMEMBERED_SYNC).then((value: unknown) => {
            if (active) {
                setState({ key, hint: readRememberedSync(value, live.login, repo) });
            }
        });
        return () => {
            active = false;
        };
    }, [live.prefs, key]);
    return state !== null && state.key === key ? state.hint : null;
}
