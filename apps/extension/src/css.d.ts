declare module "*.css" {
    const text: string;
    export default text;
}

// The small part of the Chrome extension API that Raiden uses.
declare const chrome: {
    runtime: {
        id: string;
        getURL(path: string): string;
        openOptionsPage(): Promise<void>;
        onInstalled: { addListener(listener: () => void): void };
        onStartup: { addListener(listener: () => void): void };
    };
    action: { onClicked: { addListener(listener: () => void): void } };
    tabs: { create(options: { url: string }): Promise<unknown> };
    storage?: {
        onChanged: {
            addListener(listener: (changes: Record<string, unknown>, area: string) => void): void;
            removeListener(listener: (changes: Record<string, unknown>, area: string) => void): void;
        };
        local: {
            get(key: string | string[]): Promise<Record<string, unknown>>;
            remove(keys: string[]): Promise<void>;
            set(items: Record<string, unknown>): Promise<void>;
            setAccessLevel(options: { accessLevel: "TRUSTED_CONTEXTS" }): Promise<void>;
        };
    };
};

// The built-in web view addresses. The build sets it in the frame and settings bundles only.
declare const __RAIDEN_BUILT_IN_ADDRESSES__: unknown;
