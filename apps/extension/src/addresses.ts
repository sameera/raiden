import { SAVED_ADDRESSES_KEY, readSavedAddresses, type SavedAddresses } from "@raiden/shared";

interface LocalStorage {
    get(key: string): Promise<Record<string, unknown>>;
    set(items: Record<string, unknown>): Promise<void>;
}

// The saved addresses in this browser's local extension storage. Only extension pages use it; the
// content script on github.com has no access to the storage (#169 D3).
export interface AddressStore {
    read(): Promise<SavedAddresses>;
    write(saved: SavedAddresses): Promise<void>;
}

export function addressStore(local: LocalStorage): AddressStore {
    return {
        async read(): Promise<SavedAddresses> {
            return readSavedAddresses((await local.get(SAVED_ADDRESSES_KEY))[SAVED_ADDRESSES_KEY]);
        },
        async write(saved: SavedAddresses): Promise<void> {
            await local.set({ [SAVED_ADDRESSES_KEY]: saved });
        },
    };
}
