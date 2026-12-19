import { createContext } from "preact";
import type { ComponentChildren, VNode } from "preact";
import { useContext, useEffect, useMemo, useState } from "preact/hooks";

// One repository: its owner, its name, and its github.com address.
export interface Repo {
    owner: string;
    name: string;
    url: string;
}

// The repository context (D1): the one shared, changeable holder of the current repository.
// A host writes it through its repository source. Any component reads it with useRepo() and
// re-renders when it changes. "none" is null. In the web view it can also hold the All Projects
// choice (D1): get() then reads null, as every reader of the current repository expects, and only
// the shell, the breadcrumb and the repository menu ask allProjects().
export interface RepoStore {
    get(): Repo | null;
    // Sets a repository or "none". Either one replaces an All Projects choice.
    set(repo: Repo | null): void;
    allProjects(): boolean;
    setAllProjects(): void;
    subscribe(listener: () => void): () => void;
}

export function sameRepo(a: Repo | null, b: Repo | null): boolean {
    return a === b || (a !== null && b !== null && a.owner === b.owner && a.name === b.name && a.url === b.url);
}

// Works out the repository from its web address, for example https://github.com/acme/widgets.
export function repoFromUrl(url: string | undefined): Repo | null {
    if (!url) {
        return null;
    }
    let parsed: URL;
    try {
        parsed = new URL(url);
    } catch {
        return null;
    }
    const [owner, name]: string[] = parsed.pathname.split("/").filter(Boolean);
    if (!owner || !name) {
        return null;
    }
    return { owner, name, url: `${parsed.origin}/${owner}/${name}` };
}

export function createRepoStore(initial: Repo | null = null): RepoStore {
    let current: Repo | null = initial;
    let all: boolean = false;
    const listeners: Set<() => void> = new Set();
    return {
        get: () => current,
        set(repo: Repo | null): void {
            if (sameRepo(current, repo) && !all) {
                return;
            }
            current = repo;
            all = false;
            listeners.forEach((l) => l());
        },
        allProjects: () => all,
        setAllProjects(): void {
            if (all) {
                return;
            }
            current = null;
            all = true;
            listeners.forEach((l) => l());
        },
        subscribe(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    };
}

export const RepoContext = createContext<RepoStore | undefined>(undefined);

// The current repository, or null for "none". Re-renders the component when it changes.
export function useRepo(): Repo | null {
    const store: RepoStore | undefined = useContext(RepoContext);
    const [repo, setRepo] = useState<Repo | null>(store?.get() ?? null);
    useEffect(() => {
        if (!store) {
            return;
        }
        setRepo(store.get());
        return store.subscribe(() => setRepo(store.get()));
    }, [store]);
    return store ? repo : null;
}

export function useRepoStore(): RepoStore | undefined {
    return useContext(RepoContext);
}

// True while the web view holds the All Projects choice. Only the shell and the banner read it.
export function useAllProjects(): boolean {
    const store: RepoStore | undefined = useContext(RepoContext);
    const [all, setAll] = useState<boolean>(store?.allProjects() ?? false);
    useEffect(() => {
        if (!store) {
            return;
        }
        setAll(store.allProjects());
        return store.subscribe(() => setAll(store.allProjects()));
    }, [store]);
    return store ? all : false;
}

// Sets the current repository for everything inside, whatever the shell holds (epic #337, D9). All
// Projects holds "none" in the shell, and each origin group sits in its lead repository's scope so
// its links and short references behave as on that repository's own page.
export function WithRepo({ repo, children }: { repo: Repo | undefined; children: ComponentChildren }): VNode {
    const store: RepoStore | undefined = useMemo(() => (repo ? createRepoStore(repo) : undefined), [repo?.owner, repo?.name, repo?.url]);
    return store ? <RepoContext.Provider value={store}>{children}</RepoContext.Provider> : <>{children}</>;
}
