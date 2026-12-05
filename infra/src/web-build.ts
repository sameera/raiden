// The web view build takes its three settings from the deployment itself (D9).
import { isExtensionId } from "./framing.ts";

// Reads one secret store; null when the store has no value yet.
export type ReadSecret = (id: string) => Promise<string | null>;

// The client ID comes from the sign-in settings store. The client secret store is never read,
// so the web build cannot leak the secret (G9).
export async function readClientId(read: ReadSecret, backend: Record<string, string>): Promise<string | null> {
    const store: string | undefined = backend.SignInSettingsArn;
    if (!store) {
        return null;
    }
    const raw: string | null = await read(store);
    if (!raw) {
        return null;
    }
    const id: unknown = (JSON.parse(raw) as { clientId?: unknown }).clientId;
    return typeof id === "string" && id.trim() !== "" ? id.trim() : null;
}

// The extension ID comes from the same store; "" when none is stored, which allows no framing.
export async function readExtensionId(read: ReadSecret, backend: Record<string, string>): Promise<string> {
    const store: string | undefined = backend.SignInSettingsArn;
    const raw: string | null = store ? await read(store) : null;
    if (!raw) {
        return "";
    }
    const id: unknown = (JSON.parse(raw) as { extensionId?: unknown }).extensionId;
    const value: string = typeof id === "string" ? id.trim() : "";
    if (value !== "" && !isExtensionId(value)) {
        throw new Error("the stored extension ID is not valid; run pnpm aws:settings to store it again");
    }
    return value;
}

// Exactly the three values the existing web view build reads. They are passed in the build's
// environment, so they win over any local settings file. No client ID, no build (G20).
export function webBuildEnv(backendUrl: string, webViewUrl: string, clientId: string | null): Record<string, string> {
    if (!clientId) {
        throw new Error("no client ID is set; run pnpm aws:settings first");
    }
    return {
        RAIDEN_BACKEND_URL: backendUrl,
        RAIDEN_WEB_RETURN_URL: webViewUrl,
        RAIDEN_GITHUB_CLIENT_ID: clientId,
    };
}
