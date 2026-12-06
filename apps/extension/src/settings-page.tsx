import { useEffect, useState } from "preact/hooks";
import {
    addressFor,
    checkAddress,
    checkOwner,
    isOwnerName,
    listAddresses,
    withAddress,
    withoutAddress,
    type SavedAddress,
    type SavedAddresses,
} from "@raiden/shared";
import type { AddressStore } from "./addresses.ts";

// The owner a Connect button put in the page's address (#169 D6). It only fills in the form; a
// malformed or forged hint is dropped, and nothing is saved until the person presses Save (G14).
export function ownerHint(search: string): string {
    const owner: string = new URLSearchParams(search).get("owner") ?? "";
    return isOwnerName(owner) ? owner : "";
}

interface Props {
    store: AddressStore;
    owner?: string;
}

export function SettingsPage({ store, owner: hint = "" }: Props) {
    const [saved, setSaved] = useState<SavedAddresses>({});
    const [loaded, setLoaded] = useState<boolean>(false);
    const [owner, setOwner] = useState<string>(hint);
    const [address, setAddress] = useState<string>("");
    const [error, setError] = useState<string>("");
    const [notice, setNotice] = useState<string>("");

    useEffect(() => {
        void store
            .read()
            .then(setSaved)
            .catch(() => setError("The saved addresses could not be read."))
            .finally(() => setLoaded(true));
    }, [store]);

    const current: SavedAddress | undefined = isOwnerName(owner) ? addressFor(saved, owner) : undefined;

    async function save(event: Event): Promise<void> {
        event.preventDefault();
        setNotice("");
        const ownerName: string = owner.trim();
        const ownerCheck = checkOwner(ownerName);
        if (!ownerCheck.ok) {
            setError(ownerCheck.reason);
            return;
        }
        const addressCheck = checkAddress(address);
        if (!addressCheck.ok) {
            setError(addressCheck.reason);
            return;
        }
        try {
            // Read again so a change made in another settings tab is not overwritten.
            const next: SavedAddresses = withAddress(await store.read(), ownerName, addressCheck.address);
            await store.write(next);
            setSaved(next);
            setAddress("");
            setError("");
            setNotice(`Saved the address for ${ownerName}.`);
        } catch {
            setError("The address could not be saved.");
        }
    }

    async function remove(entry: SavedAddress): Promise<void> {
        setNotice("");
        try {
            const next: SavedAddresses = withoutAddress(await store.read(), entry.owner);
            await store.write(next);
            setSaved(next);
            setError("");
            setNotice(`Removed the address for ${entry.owner}.`);
        } catch {
            setError("The address could not be removed.");
        }
    }

    const entries: SavedAddress[] = listAddresses(saved);
    return (
        <main class="rd-settings">
            <h1 class="rd-text-view-title">Raiden settings</h1>
            <p class="rd-settings__muted">
                Each GitHub owner has one web view address. The Raiden tab on that owner's repositories shows the web view.
                The addresses stay on this browser only.
            </p>
            <section aria-labelledby="rd-settings-list">
                <h2 id="rd-settings-list" class="rd-text-title">Saved addresses</h2>
                {loaded && entries.length === 0 && <p class="rd-settings__muted">No addresses saved yet.</p>}
                {entries.length > 0 && (
                    <ul class="rd-settings__list">
                        {entries.map((entry: SavedAddress) => (
                            <li key={entry.owner.toLowerCase()} class="rd-settings__row">
                                <span class="rd-text-body-strong">{entry.owner}</span>
                                <span class="rd-text-ref rd-settings__address">{entry.address}</span>
                                <button
                                    type="button"
                                    class="rd-btn rd-btn--danger rd-btn--sm"
                                    aria-label={`Remove the address for ${entry.owner}`}
                                    onClick={() => void remove(entry)}
                                >
                                    Remove
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
                <p class="rd-text-small rd-settings__muted">
                    Removing an address deletes it from this browser only. You stay signed in to that web view. On a shared
                    computer, open Settings in the Raiden tab and sign out first.
                </p>
            </section>
            <section aria-labelledby="rd-settings-form">
                <h2 id="rd-settings-form" class="rd-text-title">Save an address</h2>
                <form class="rd-settings__form" onSubmit={(e: Event) => void save(e)} noValidate>
                    <label class="rd-text-body-strong" for="rd-settings-owner">
                        Owner
                    </label>
                    <input
                        id="rd-settings-owner"
                        class="rd-input"
                        value={owner}
                        placeholder="acme"
                        autocomplete="off"
                        spellcheck={false}
                        onInput={(e: Event) => setOwner((e.target as HTMLInputElement).value)}
                    />
                    <label class="rd-text-body-strong" for="rd-settings-address">
                        Web view address
                    </label>
                    <input
                        id="rd-settings-address"
                        class="rd-input"
                        value={address}
                        placeholder="https://raiden.example.com"
                        autocomplete="off"
                        spellcheck={false}
                        onInput={(e: Event) => setAddress((e.target as HTMLInputElement).value)}
                    />
                    {current && (
                        <p class="rd-text-small" role="status">
                            {current.owner} already has the address <span class="rd-text-ref">{current.address}</span>. Saving
                            replaces it.
                        </p>
                    )}
                    {error && (
                        <p class="rd-text-small rd-settings__error" role="alert">
                            {error}
                        </p>
                    )}
                    {notice && (
                        <p class="rd-text-small" role="status">
                            {notice}
                        </p>
                    )}
                    <div>
                        <button type="submit" class="rd-btn rd-btn--primary">
                            Save
                        </button>
                    </div>
                </form>
            </section>
        </main>
    );
}
