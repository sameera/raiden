// Popup sign-in for the framed web view (D3, D4). The frame opens GitHub's sign-in in a popup. The
// popup returns to the web view's own return address and only relays the one-time code and state
// to the frame, then closes. It holds no token and keeps nothing. The frame checks the sender and
// the state, exchanges the code with its own backend and keeps the sign-in in its own storage.
import type { SignInPort } from "@raiden/app";
import {
    checkReturn,
    exchangeCode,
    removeReturnParams,
    startAttempt,
    type GitHubClient,
    type PendingAttempt,
    type SignInRecord,
} from "@raiden/shared";
import { PENDING_KEY, SIGNED_OUT_KEY, isReturn, wasSignedOut, webRecordStore, webSignInPort, type WebSignInDeps } from "./signin.ts";

export const RESULT_TYPE: string = "raiden:signin-result";
const POPUP_NAME: string = "raiden-signin";
const POPUP_FEATURES: string = "popup,width=520,height=720";
const CLOSED_POLL_MS: number = 500;

export interface PopupHandle {
    readonly closed: boolean;
    location: { href: string };
    close(): void;
}

// The window as the framed sign-in and the popup relay use it.
export interface PopupWin {
    location: { href: string; origin: string; assign(url: string): void };
    history: { replaceState(state: unknown, title: string, url: string): void };
    opener: { postMessage(message: unknown, targetOrigin: string): void } | null;
    open(url: string, name: string, features: string): PopupHandle | null;
    close(): void;
    addEventListener(type: "message", listener: (event: MessageEvent) => void): void;
    removeEventListener(type: "message", listener: (event: MessageEvent) => void): void;
}

export type FramedSignInDeps = Omit<WebSignInDeps, "win"> & { win: PopupWin };

interface RelayedResult {
    type: typeof RESULT_TYPE;
    code?: string;
    state?: string;
    error?: boolean;
}

function safely<T>(run: () => T, fallback: T): T {
    try {
        return run();
    } catch {
        return fallback;
    }
}

// Runs in the popup before anything mounts. When this load is GitHub's return to a popup that a
// frame opened, it posts the result to the opener, addressed to the web view's own origin only,
// and closes the window. Returns true when it handled the load. The popup holds no pending attempt
// of its own: only the frame does (G6).
export function relayPopupReturn(win: PopupWin, session: Storage): boolean {
    const href: string = win.location.href;
    if (!win.opener || !safely(() => isReturn(href), false)) {
        return false;
    }
    if (safely(() => session.getItem(PENDING_KEY), null) !== null) {
        // This tab started the sign-in itself, so it is the full-page flow.
        return false;
    }
    const params: URLSearchParams = new URL(href).searchParams;
    const code: string | null = params.get("code");
    const state: string | null = params.get("state");
    const message: RelayedResult =
        params.has("error") || !code || !state ? { type: RESULT_TYPE, error: true } : { type: RESULT_TYPE, code, state };
    // The code and state leave the address and history entry first (G18).
    win.history.replaceState(null, "", removeReturnParams(href));
    safely(() => win.opener?.postMessage(message, win.location.origin), undefined);
    win.close();
    return true;
}

function readResult(data: unknown): RelayedResult | null {
    if (typeof data !== "object" || data === null || (data as { type?: unknown }).type !== RESULT_TYPE) {
        return null;
    }
    return data as RelayedResult;
}

// The frame's sign-in. The popup opens in the same click, before any asynchronous step, so the
// browser allows it (D4).
export function framedSignInPort(deps: FramedSignInDeps, client?: Pick<GitHubClient, "status">): SignInPort {
    const base: SignInPort = webSignInPort(deps as unknown as WebSignInDeps, client);
    return {
        ...base,
        async signIn(): Promise<{ login: string } | null> {
            const popup: PopupHandle | null = deps.win.open("about:blank", POPUP_NAME, POPUP_FEATURES);
            if (!popup) {
                return null;
            }
            let settle: (value: { login: string } | null) => void = () => undefined;
            const done: Promise<{ login: string } | null> = new Promise((resolve) => {
                settle = resolve;
            });
            let finished: boolean = false;
            let pending: PendingAttempt | null = null;
            let timer: ReturnType<typeof setInterval> | undefined;
            const finish = (value: { login: string } | null): void => {
                if (finished) {
                    return;
                }
                finished = true;
                deps.win.removeEventListener("message", onMessage);
                clearInterval(timer);
                safely(() => deps.session.removeItem(PENDING_KEY), undefined);
                safely(() => popup.close(), undefined);
                settle(value);
            };
            const onMessage = (event: MessageEvent): void => {
                // Only the web view's own origin, and only the popup this frame opened (G4).
                if (event.origin !== deps.win.location.origin || event.source !== (popup as unknown)) {
                    return;
                }
                const result: RelayedResult | null = readResult(event.data);
                if (!result || !pending) {
                    return;
                }
                // The attempt is used up by the first result, whether it succeeds or fails (G5).
                const attempt: PendingAttempt = pending;
                pending = null;
                safely(() => deps.session.removeItem(PENDING_KEY), undefined);
                const returned: string = (() => {
                    if (result.error || typeof result.code !== "string" || typeof result.state !== "string") {
                        return "";
                    }
                    const url: URL = new URL(deps.returnUrl);
                    url.searchParams.set("code", result.code);
                    url.searchParams.set("state", result.state);
                    return url.toString();
                })();
                const checked = checkReturn(returned, attempt);
                if (!checked.ok) {
                    finish(null);
                    return;
                }
                void (async (): Promise<void> => {
                    try {
                        const record: SignInRecord = await exchangeCode(deps.settings, deps.fetch, checked.code, attempt);
                        await webRecordStore(deps.local).set(record);
                        safely(() => deps.session.removeItem(SIGNED_OUT_KEY), undefined);
                        finish({ login: record.login });
                    } catch {
                        finish(null);
                    }
                })();
            };
            deps.win.addEventListener("message", onMessage);
            // A popup closed before it reports leaves the person signed out and Sign in usable (D4).
            timer = setInterval(() => {
                if (popup.closed) {
                    finish(null);
                }
            }, CLOSED_POLL_MS);
            try {
                const started = await startAttempt(deps.settings, deps.returnUrl, { chooser: wasSignedOut(deps.session) });
                if (finished || popup.closed) {
                    finish(null);
                    return done;
                }
                pending = started.pending;
                deps.session.setItem(PENDING_KEY, JSON.stringify(started.pending));
                popup.location.href = started.url;
            } catch {
                finish(null);
            }
            return done;
        },
    };
}
