import { useEffect, useState } from "preact/hooks";
import { addressFor, fragmentRepo, mergeAddresses, type FragmentRepo, type SavedAddress, type SavedAddresses } from "@raiden/shared";
import type { AddressStore } from "./addresses.ts";

interface Props {
    store: AddressStore;
    // The addresses built into the extension. A saved address for the same owner replaces one.
    builtIn?: SavedAddresses;
    // The address fragment of this page, as the content script wrote it.
    hash: string;
    // Opens the settings page in a new tab with the owner filled in (#169 D6).
    connect(owner: string): void;
}

// The extension page the Raiden tab frames (#169 D1). It takes the repository's owner from its own
// fragment, looks the owner up in the built-in and saved addresses, and frames that web view with the fragment
// copied on unchanged. With no address for the owner it shows a prompt with one Connect button.
// It never takes a web view address from its own address (G12), and it only reads the saved
// addresses (G15). A missing or malformed repository shows neither the web view nor the prompt (G8).
export function FramePage({ store, builtIn = {}, hash, connect }: Props) {
    const [saved, setSaved] = useState<SavedAddresses | null>(null);
    useEffect(() => {
        const load = (): void => {
            void store
                .read()
                .then(setSaved)
                .catch(() => setSaved({}));
        };
        load();
        // A save, replace or remove in another tab changes what shows, with no reload (G7).
        return store.watch(load);
    }, [store]);

    const repo: FragmentRepo | null = fragmentRepo(hash);
    if (!saved || !repo) {
        return null;
    }
    const entry: SavedAddress | undefined = addressFor(mergeAddresses(builtIn, saved), repo.owner);
    if (!entry) {
        return (
            <main class="rd-prompt">
                <h1 class="rd-text-title">No Raiden web view is connected for {repo.owner}</h1>
                <p class="rd-prompt__text">
                    Connect {repo.owner} to your team's Raiden web view to see it here.
                </p>
                <button type="button" class="rd-btn rd-btn--primary" onClick={() => connect(repo.owner)}>
                    Connect
                </button>
            </main>
        );
    }
    // The same frame element stays while only the fragment differs, so the web view updates in
    // place (G9, G10). A different address loads that web view.
    return <iframe class="rd-frame" title="Raiden" src={`${entry.address}${hash}`} />;
}
