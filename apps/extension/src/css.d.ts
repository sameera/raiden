declare module "*.css" {
    const text: string;
    export default text;
}

// The small part of the Chrome extension API that Raiden uses.
declare const chrome: {
    runtime: {
        id: string;
        getURL(path: string): string;
        sendMessage(message: unknown): Promise<unknown>;
        openOptionsPage(): Promise<void>;
        onInstalled: { addListener(listener: () => void): void };
        onStartup: { addListener(listener: () => void): void };
        onMessage: {
            addListener(
                listener: (message: unknown, sender: { id?: string }, respond: (response: unknown) => void) => boolean,
            ): void;
        };
    };
    identity: {
        getRedirectURL(): string;
        launchWebAuthFlow(details: { url: string; interactive: boolean }): Promise<string | undefined>;
    };
    action: { onClicked: { addListener(listener: () => void): void } };
    tabs: { create(options: { url: string }): Promise<unknown> };
    storage?: {
        onChanged: {
            addListener(listener: (changes: Record<string, unknown>, area: string) => void): void;
            removeListener(listener: (changes: Record<string, unknown>, area: string) => void): void;
        };
        local: {
            get(key: string): Promise<Record<string, unknown>>;
            set(items: Record<string, unknown>): Promise<void>;
            setAccessLevel(options: { accessLevel: "TRUSTED_CONTEXTS" }): Promise<void>;
        };
    };
};
