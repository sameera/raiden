import { SAVED_ADDRESSES_KEY, readSavedAddresses, type SavedAddresses } from "@raiden/shared";

interface LocalStorage {
    get(key: string): Promise<Record<string, unknown>>;
    set(items: Record<string, unknown>): Promise<void>;
}

type ChangeListener = (changes: Record<string, unknown>, area: string) => void;

// Extension pages receive storage changes from every tab, so no messaging is needed (#169 D5).
interface StorageEvents {
    addListener(listener: ChangeListener): void;
    removeListener(listener: ChangeListener): void;
}

// The saved addresses in this browser's local extension storage. Only extension pages use it; the
// content script on github.com has no access to the storage (#169 D3).
export interface AddressStore {
    read(): Promise<SavedAddresses>;
    write(saved: SavedAddresses): Promise<void>;
    // Calls back whenever the saved addresses change, in this tab or another. Returns a stop function.
    watch(onChange: () => void): () => void;
}

export function addressStore(local: LocalStorage, events?: StorageEvents): AddressStore {
    return {
        async read(): Promise<SavedAddresses> {
            return readSavedAddresses((await local.get(SAVED_ADDRESSES_KEY))[SAVED_ADDRESSES_KEY]);
        },
        async write(saved: SavedAddresses): Promise<void> {
            await local.set({ [SAVED_ADDRESSES_KEY]: saved });
        },
        watch(onChange: () => void): () => void {
            const listener: ChangeListener = (changes: Record<string, unknown>, area: string): void => {
                if (area === "local" && SAVED_ADDRESSES_KEY in changes) {
                    onChange();
                }
            };
            events?.addListener(listener);
            return () => events?.removeListener(listener);
        },
    };
}
