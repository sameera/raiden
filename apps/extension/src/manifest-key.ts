// Adds the fixed key that keeps the extension's ID stable. It is the extension build's only input
// (#171 D1). The build checks the key first (`loadExtensionEnv`); this throws on an empty key too,
// so no manifest is written without one and Chrome never assigns an ID from the folder.
export function keyedManifest(manifest: Record<string, unknown>, extensionKey: string): Record<string, unknown> {
    if (!extensionKey) {
        throw new Error("RAIDEN_EXTENSION_KEY is empty. A manifest without `key` gives the extension a folder-based ID.");
    }
    return { ...manifest, key: extensionKey };
}
