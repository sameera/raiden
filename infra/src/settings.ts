// The settings command: gives the deployed backend its GitHub App settings from the production
// env file or the terminal (D6, D7). AWS and the terminal are reached only through injected dependencies.
import { parseEnv } from "node:util";
import { BACKEND_STACK, WEB_STACK } from "./names.ts";
import { isExtensionId } from "./framing.ts";
import { checkHealth, type Outputs } from "./setup.ts";

export interface SignInSettings {
    clientId: string;
    // The client ID of the App for terminals. Absent when the team has none.
    terminalClientId?: string;
    allowedRedirects: string[];
    allowedOrigins: string[];
    // The Raiden extension's ID, or "" when none is set. The web view update reads it to choose
    // which page may frame the web view; an empty value means no page may.
    extensionId: string;
}

export interface SettingsDeps {
    outputs(stack: string): Promise<Outputs | null>;
    // Returns the answer, or the suggestion when the answer is blank.
    ask(question: string, suggested?: string): Promise<string>;
    // A hidden prompt, or a line of standard input when it is not a terminal (G8).
    askSecret(question: string): Promise<string>;
    putSecret(id: string, value: string): Promise<void>;
    // Sets a configuration value that holds no secret, so Lambda starts fresh instances that read
    // the stores again, and waits until the update finishes (D7).
    recycle(functionName: string, version: string): Promise<void>;
    health(url: string): Promise<boolean>;
    now(): string;
    log(line: string): void;
}

// The command takes no arguments at all, so the client secret can never be one (G8).
export function assertNoArguments(argv: string[]): void {
    if (argv.length > 0) {
        throw new Error("the settings command takes no arguments; use .env.backend.prod or enter values at the prompts");
    }
}

export function suggestAddresses(
    webViewUrl: string | null,
    extensionId: string | null,
): Pick<SignInSettings, "allowedRedirects" | "allowedOrigins"> {
    const allowedRedirects: string[] = [];
    const allowedOrigins: string[] = [];
    if (webViewUrl) {
        allowedRedirects.push(new URL(webViewUrl).toString());
        allowedOrigins.push(new URL(webViewUrl).origin);
    }
    if (extensionId) {
        allowedRedirects.push(`https://${extensionId}.chromiumapp.org/`);
        allowedOrigins.push(`chrome-extension://${extensionId}`);
    }
    return { allowedRedirects, allowedOrigins };
}

// Blank for both means no App for terminals. Anything else must be both, for a second App.
export function assertTerminalApp(clientId: string, terminalClientId: string, terminalClientSecret: string): void {
    if ((terminalClientId === "") !== (terminalClientSecret === "")) {
        throw new Error("the App for terminals needs both its client ID and its client secret; nothing was stored");
    }
    if (terminalClientId === clientId) {
        throw new Error("the App for terminals must be a second App, not the same client ID; nothing was stored");
    }
}

// Blank means no extension. Anything else must be a Chrome extension ID.
export function assertExtensionId(id: string): void {
    if (id !== "" && !isExtensionId(id)) {
        throw new Error("the extension ID must be 32 letters from a to p, as shown in chrome://extensions");
    }
}

function list(s: string): string[] {
    return s
        .split(",")
        .map((p: string) => p.trim())
        .filter((p: string) => p !== "");
}

interface ProductionSettings extends SignInSettings {
    clientSecret: string;
    terminalClientId: string;
    terminalClientSecret: string;
}

function productionSettings(source: string | null): ProductionSettings | null {
    if (source === null) return null;
    const env = parseEnv(source);
    const clientId = env.GITHUB_CLIENT_ID?.trim();
    const clientSecret = env.GITHUB_CLIENT_SECRET?.trim();
    const allowedRedirects = list(env.RAIDEN_ALLOWED_REDIRECTS ?? "");
    const allowedOrigins = list(env.RAIDEN_ALLOWED_ORIGINS ?? "");
    const extensionId = (env.RAIDEN_EXTENSION_ID ?? "").trim();
    if (!clientId || !clientSecret || allowedRedirects.length === 0 || allowedOrigins.length === 0) return null;
    const terminalClientId = (env.GITHUB_TERMINAL_CLIENT_ID ?? "").trim();
    const terminalClientSecret = (env.GITHUB_TERMINAL_CLIENT_SECRET ?? "").trim();
    return { clientId, clientSecret, allowedRedirects, allowedOrigins, extensionId, terminalClientId, terminalClientSecret };
}

export async function runSettings(deps: SettingsDeps, productionEnv: string | null = null): Promise<void> {
    const backend: Outputs | null = await deps.outputs(BACKEND_STACK);
    if (!backend?.ClientSecretArn || !backend.SignInSettingsArn || !backend.FunctionName || !backend.BackendUrl) {
        throw new Error("the backend is not deployed; run pnpm aws:setup first");
    }
    const web: Outputs | null = await deps.outputs(WEB_STACK);
    const webViewUrl: string | null = web?.WebViewUrl ?? null;

    const fromFile = productionSettings(productionEnv);
    const useFile = fromFile && /^(y|yes)$/i.test(
        (await deps.ask("Use GitHub App settings from .env.backend.prod? (yes/no)", "no")).trim(),
    );
    let clientId: string;
    let clientSecret: string;
    let allowedRedirects: string[];
    let allowedOrigins: string[];
    let extensionId: string;
    let terminalClientId: string;
    let terminalClientSecret: string = "";
    if (useFile) {
        ({ clientId, clientSecret, allowedRedirects, allowedOrigins, extensionId, terminalClientId, terminalClientSecret } =
            fromFile);
        assertExtensionId(extensionId);
    } else {
        clientId = (await deps.ask("GitHub App client ID")).trim();
        if (!clientId) throw new Error("a client ID is required");
        extensionId = (await deps.ask("Chrome extension ID (blank if none)")).trim();
        assertExtensionId(extensionId);
        clientSecret = (await deps.askSecret("GitHub App client secret (hidden)")).trim();
        if (!clientSecret) throw new Error("a client secret is required");
        const suggested = suggestAddresses(webViewUrl, extensionId);
        allowedRedirects = list(await deps.ask("Allowed return addresses, comma-separated", suggested.allowedRedirects.join(",")));
        allowedOrigins = list(await deps.ask("Allowed origins, comma-separated", suggested.allowedOrigins.join(",")));
        terminalClientId = (await deps.ask("Client ID of the App for terminals (blank if none)")).trim();
        if (terminalClientId) {
            terminalClientSecret = (await deps.askSecret("Client secret of the App for terminals (hidden)")).trim();
        }
    }
    assertTerminalApp(clientId, terminalClientId, terminalClientSecret);
    if (terminalClientId && !backend.TerminalClientSecretArn) {
        throw new Error("the backend has no store for the App for terminals; run pnpm aws:update-backend first");
    }

    const settings: SignInSettings = {
        clientId,
        terminalClientId: terminalClientId || undefined,
        allowedRedirects,
        allowedOrigins,
        extensionId,
    };
    await deps.putSecret(backend.ClientSecretArn, clientSecret);
    if (terminalClientId) {
        await deps.putSecret(backend.TerminalClientSecretArn!, terminalClientSecret);
    }
    await deps.putSecret(backend.SignInSettingsArn, JSON.stringify(settings));
    deps.log("Settings stored. Restarting the backend so it reads them.");
    await deps.recycle(backend.FunctionName, deps.now());
    await checkHealth(deps, backend.BackendUrl);
    deps.log(`Client ID: ${clientId}`);
    deps.log(`Allowed return addresses: ${allowedRedirects.join(", ") || "(none)"}`);
    deps.log(`Allowed origins: ${allowedOrigins.join(", ") || "(none)"}`);
    deps.log(
        extensionId
            ? `Extension ID: ${extensionId}`
            : "No extension ID is stored. No site may frame the web view until one is stored.",
    );
    deps.log("The backend now uses these settings.");
    deps.log(
        terminalClientId
            ? "Saving daily updates is on."
            : "Saving daily updates is off: no App for terminals is stored. Run this command again to add one.",
    );
}
