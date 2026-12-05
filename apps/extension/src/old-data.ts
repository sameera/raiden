// Deletes the sign-in data that versions before #169 wrote to extension storage (#171 D5). It
// deletes by name and never clears the whole area, so the saved addresses and any key a later
// version adds are left alone.

// The keys of the last version before #169: the sign-in record, and every preference the old
// Raiden tab wrote through the content script. That version kept a pending sign-in attempt in
// the worker's memory only, so it has no key. The record holds the GitHub tokens (G11).
export const OLD_SIGN_IN_KEYS: readonly string[] = [
    "raiden.signin",
    "sidebarCollapsed",
    "groomBacklogWidth",
    "groomSheetWidth",
    "groomBandFilters",
    "repository",
    "repositories",
];

export interface OldDataStorage {
    get(keys: string[]): Promise<Record<string, unknown>>;
    remove(keys: string[]): Promise<void>;
}

// Removes the old keys that exist. With none present it writes nothing. A failure is logged, so
// the worker keeps running (R1 of #169 treats the same call alike).
export async function clearOldSignInData(
    storage: OldDataStorage | undefined,
    log: (message: string, error: unknown) => void = (message, error) => console.error(message, error),
): Promise<boolean> {
    try {
        if (!storage) {
            throw new Error("Extension storage is unavailable.");
        }
        const present: string[] = Object.keys(await storage.get([...OLD_SIGN_IN_KEYS]));
        if (present.length > 0) {
            await storage.remove(present);
        }
        return true;
    } catch (error) {
        log("Raiden could not clear the old sign-in data.", error);
        return false;
    }
}
