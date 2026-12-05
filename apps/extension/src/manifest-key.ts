// Adds the fixed key that keeps the extension's ID stable. It is the extension build's only input
// (#171 D1). Without a key the manifest is unchanged and Chrome assigns an ID from the folder.
export function keyedManifest(manifest: Record<string, unknown>, extensionKey: string): Record<string, unknown> {
    return extensionKey ? { ...manifest, key: extensionKey } : { ...manifest };
}
