import { useEffect, useState } from "preact/hooks";
import { addressFor, fragmentRepo, type FragmentRepo, type SavedAddress, type SavedAddresses } from "@raiden/shared";
import type { AddressStore } from "./addresses.ts";

interface Props {
    store: AddressStore;
    // The address fragment of this page, as the content script wrote it.
    hash: string;
}

// The extension page the Raiden tab frames (#169 D1). It takes the repository's owner from its own
// fragment, looks the owner up in the saved addresses, and frames that web view with the fragment
// copied on unchanged. It never takes a web view address from its own address (G12), and it only
// reads the saved addresses (G15). A missing or malformed repository shows nothing (G8).
export function FramePage({ store, hash }: Props) {
    const [saved, setSaved] = useState<SavedAddresses | null>(null);
    useEffect(() => {
        void store
            .read()
            .then(setSaved)
            .catch(() => setSaved({}));
    }, [store]);

    const repo: FragmentRepo | null = fragmentRepo(hash);
    const entry: SavedAddress | undefined = saved && repo ? addressFor(saved, repo.owner) : undefined;
    if (!entry) {
        return null;
    }
    // The same frame element stays while only the fragment differs, so the web view updates in
    // place (G9, G10). A different address loads that web view.
    return <iframe class="rd-frame" title="Raiden" src={`${entry.address}${hash}`} />;
}
