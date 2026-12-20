import { useEffect } from "preact/hooks";
import type { PreferenceStore } from "./mount.tsx";
import type { Repo, RepoStore } from "./repo.tsx";

export const REMEMBERED: string = "repository";

// The stored shape: the login of the person who wrote it, plus the repository's owner, name and
// address. Never a token or other sign-in data (G14).
export interface Remembered extends Repo {
    login: string;
}

export function readRemembered(value: unknown, login: string): Repo | null {
    if (typeof value !== "object" || value === null) {
        return null;
    }
    const v = value as Record<string, unknown>;
    if (
        v.login !== login ||
        typeof v.owner !== "string" ||
        typeof v.name !== "string" ||
        typeof v.url !== "string"
    ) {
        return null;
    }
    return { owner: v.owner, name: v.name, url: v.url };
}

// The remembered choice (D3): a repository, All Projects, or nothing. The All Projects shape has
// no owner, name or address, so an older build reads it as no remembered repository.
export function readChoice(value: unknown, login: string): Repo | "all" | null {
    const repo: Repo | null = readRemembered(value, login);
    if (repo) {
        return repo;
    }
    if (typeof value === "object" && value !== null) {
        const v = value as Record<string, unknown>;
        if (v.login === login && v.allProjects === true) {
            return "all";
        }
    }
    return null;
}

export function writeAllProjects(prefs: PreferenceStore | undefined, login: string): void {
    void prefs?.set(REMEMBERED, { login, allProjects: true });
}

// The All Projects pick: it becomes current and is remembered for this person, in the same value.
export function pickAllProjects(store: RepoStore | undefined, prefs: PreferenceStore | undefined, login: string): void {
    store?.setAllProjects();
    writeAllProjects(prefs, login);
}

export function writeRemembered(prefs: PreferenceStore | undefined, login: string, repo: Repo): void {
    const value: Remembered = { login, owner: repo.owner, name: repo.name, url: repo.url };
    void prefs?.set(REMEMBERED, value);
}

// The pick path: the picked repository becomes current and is remembered for this person.
export function pickRepository(store: RepoStore | undefined, prefs: PreferenceStore | undefined, login: string, repo: Repo): void {
    store?.set(repo);
    writeRemembered(prefs, login, repo);
}

// The web view's repository source, part one (D6): once sign-in resolves to a username, the
// remembered repository, if that person wrote it, becomes current at once. A value another person
// wrote is ignored. Signing out leaves the context at "none". Does nothing unless `enabled`.
export function useRemembered(
    enabled: boolean,
    login: string | null | undefined,
    prefs: PreferenceStore | undefined,
    store: RepoStore | undefined,
): void {
    useEffect(() => {
        if (!enabled || !store) {
            return;
        }
        if (!login) {
            store.set(null);
            return;
        }
        let live = true;
        void prefs?.get(REMEMBERED).then((value: unknown) => {
            const choice: Repo | "all" | null = readChoice(value, login);
            // A pick made while this read was pending wins.
            if (!live || !choice || store.get() !== null || store.allProjects()) {
                return;
            }
            if (choice === "all") {
                store.setAllProjects();
            } else {
                store.set(choice);
            }
        });
        return () => {
            live = false;
        };
    }, [enabled, login, prefs, store]);
}
