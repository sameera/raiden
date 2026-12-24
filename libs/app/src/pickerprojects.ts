import { useEffect, useState } from "preact/hooks";
import type { PreferenceStore } from "./mount.tsx";
import type { Repo } from "./repo.tsx";

export const EXCLUDED: string = "excludedProjects";

// The stored shape: the login of the person who wrote it and the "owner/name" of each project
// they left out. Excluded ones are stored, so a newly reachable project shows in the picker.
function readExcluded(value: unknown, login: string): ReadonlySet<string> {
    const v = (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
    if (v.login !== login || !Array.isArray(v.excluded)) {
        return new Set();
    }
    return new Set(v.excluded.filter((a: unknown): a is string => typeof a === "string"));
}

// The repositories the picker lists. Before the stored choice is read, it lists none.
export function pickerRepos(repos: Repo[], excluded: ReadonlySet<string> | null): Repo[] {
    return excluded ? repos.filter((r: Repo) => !excluded.has(`${r.owner}/${r.name}`)) : [];
}

export interface Exclusions {
    // Null until the stored choice of this person is read.
    excluded: ReadonlySet<string> | null;
    show: (address: string, shown: boolean) => void;
}

export function useExcludedProjects(login: string | null | undefined, prefs: PreferenceStore | undefined): Exclusions {
    const [held, setHeld] = useState<{ login: string; excluded: ReadonlySet<string> } | null>(null);
    useEffect(() => {
        if (!login) {
            setHeld(null);
            return;
        }
        let live = true;
        const hold = (value: unknown): void => {
            if (live) {
                setHeld({ login, excluded: readExcluded(value, login) });
            }
        };
        void (prefs ? prefs.get(EXCLUDED) : Promise.resolve(undefined)).then(hold, () => hold(undefined));
        return () => {
            live = false;
        };
    }, [login, prefs]);
    const excluded: ReadonlySet<string> | null = held && held.login === login ? held.excluded : null;
    const show = (address: string, shown: boolean): void => {
        if (!login || !excluded) {
            return;
        }
        const next: Set<string> = new Set(excluded);
        if (shown) {
            next.delete(address);
        } else {
            next.add(address);
        }
        setHeld({ login, excluded: next });
        void prefs?.set(EXCLUDED, { login, excluded: [...next] });
    };
    return { excluded, show };
}
