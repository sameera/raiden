// The rule for which pages may frame the web view. The web view can change sprint assignments, so
// only the Raiden extension on github.com may frame it. The browser checks every page above the
// frame, so github.com is named too.

// A Chrome extension ID is 32 letters from a to p. It goes into a response header, so anything
// else is refused.
export function isExtensionId(id: string): boolean {
    return /^[a-p]{32}$/.test(id);
}

// With no ID, the safe setting allows no framing at all.
export function frameAncestors(extensionId: string): string {
    if (extensionId === "") {
        return "frame-ancestors 'none'";
    }
    if (!isExtensionId(extensionId)) {
        throw new Error("the extension ID must be 32 letters from a to p, as shown in chrome://extensions");
    }
    return `frame-ancestors chrome-extension://${extensionId} https://github.com`;
}
