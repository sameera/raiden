// Closes extension storage to content scripts (#169 D3, G11). It is a call made at run time, not a
// manifest setting, so it runs on install and on every worker start-up, and a failure is logged (R1).
export interface AccessLevelStorage {
    setAccessLevel(options: { accessLevel: "TRUSTED_CONTEXTS" }): Promise<void>;
}

export async function closeStorageToContentScripts(
    storage: AccessLevelStorage | undefined,
    log: (message: string, error: unknown) => void = (message, error) => console.error(message, error),
): Promise<boolean> {
    try {
        if (!storage) {
            throw new Error("Extension storage is unavailable.");
        }
        await storage.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
        return true;
    } catch (error) {
        log("Raiden could not close extension storage to content scripts.", error);
        return false;
    }
}
