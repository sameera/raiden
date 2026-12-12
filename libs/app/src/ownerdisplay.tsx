// How an objective's owner shows (epic #265, story #283, D2, D12). Showing asks GitHub nothing and
// writes nothing: the handle comes from the browser's copy of people and teams when it holds the
// owner's GitHub number, and from the handle saved at assignment otherwise.
import type { VNode } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { OwnerRecord } from "./ownermenu.ts";
import { peekPeople, usePeopleStore, type PeopleCopy } from "./peoplecopy.ts";
import type { Repo } from "./repo.tsx";

// The handle to show: the copy's current handle for the same kind and number, else the saved one (G2, G3).
export function shownHandle(owner: OwnerRecord, copy: PeopleCopy | null | undefined): string {
    const hit = copy?.entries.find((e) => e.kind === owner.kind && e.id === owner.id);
    return hit && hit.handle !== "" ? hit.handle : owner.handle;
}

// The owner with the handle to show; kind and number stay as saved.
export function shownOwner(owner: OwnerRecord, copy: PeopleCopy | null | undefined): OwnerRecord {
    return { ...owner, handle: shownHandle(owner, copy) };
}

// The browser's copy for this person and repository, read from the store alone.
export function usePeopleCopy(login: string | undefined, repo: Repo | null | undefined): PeopleCopy | null {
    const store = usePeopleStore();
    const key: string = JSON.stringify([login, repo?.owner, repo?.name, repo?.url]);
    const [got, setGot] = useState<{ key: string; copy: PeopleCopy | null } | null>(null);
    useEffect(() => {
        if (!store || !login || !repo) {
            return;
        }
        let live = true;
        void peekPeople(store, login, repo).then((copy) => {
            if (live) {
                setGot({ key, copy });
            }
        });
        return () => {
            live = false;
        };
    }, [store, key]);
    return got !== null && got.key === key ? got.copy : null;
}

// The owner as plain text beside an objective; nothing when the objective has no owner (G5, G6).
export function OwnerTag({ owner, copy }: { owner: OwnerRecord | undefined; copy: PeopleCopy | null }): VNode | null {
    if (!owner) {
        return null;
    }
    return (
        <span class="rd-owner rd-text-small" data-owner="">
            {`@${shownHandle(owner, copy)}`}
        </span>
    );
}
