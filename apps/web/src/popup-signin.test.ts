// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSignInController } from "@raiden/app";
import { PENDING_KEY, RECORD_KEY, SIGNED_OUT_KEY } from "./signin.ts";
import { isFramed } from "./frame.ts";
import { RESULT_TYPE, framedSignInPort, relayPopupReturn, type FramedSignInDeps, type PopupHandle, type PopupWin } from "./popup-signin.ts";

const ORIGIN: string = "https://raiden.team.example";
const RETURN: string = `${ORIGIN}/app/`;
const settings = { clientId: "Iv1.x", backendUrl: "https://api.team.example" };

type Listener = (event: MessageEvent) => void;

// A frame and the popup it opens, wired the way the browser wires them: the popup's opener posts
// into the frame's listeners with an origin and a source.
interface Rig {
    deps: FramedSignInDeps;
    frameStorage: { local: Storage; session: Storage };
    listeners: Set<Listener>;
    popup: FakePopup;
    fetchFn: ReturnType<typeof vi.fn>;
    deliver(data: unknown, origin?: string, source?: unknown): void;
}

class FakePopup implements PopupHandle {
    closed: boolean = false;
    href: string = "about:blank";
    closeCalls: number = 0;
    location: { href: string };
    constructor() {
        const self = this;
        this.location = {
            get href(): string {
                return self.href;
            },
            set href(value: string) {
                self.href = value;
            },
        };
    }
    close(): void {
        this.closed = true;
        this.closeCalls++;
    }
}

function rig(answer: () => Response = () => Response.json({ access_token: "at", expires_in: 28_800, refresh_token: "rt", login: "octo" })): Rig {
    const listeners: Set<Listener> = new Set();
    const popup: FakePopup = new FakePopup();
    const fetchFn = vi.fn(async () => answer());
    const open = vi.fn(() => popup);
    const win: PopupWin = {
        location: { href: RETURN, origin: ORIGIN, assign: vi.fn() },
        history: { replaceState: vi.fn() },
        opener: null,
        open,
        close: vi.fn(),
        addEventListener: (_t, l) => void listeners.add(l),
        removeEventListener: (_t, l) => void listeners.delete(l),
    };
    const deps: FramedSignInDeps = {
        settings,
        returnUrl: RETURN,
        win,
        local: window.localStorage,
        session: window.sessionStorage,
        fetch: fetchFn as unknown as typeof fetch,
    };
    return {
        deps,
        frameStorage: { local: deps.local, session: deps.session },
        listeners,
        popup,
        fetchFn,
        deliver(data, origin = ORIGIN, source = popup) {
            for (const l of [...listeners]) {
                l({ data, origin, source } as unknown as MessageEvent);
            }
        },
    };
}

async function startSignIn(r: Rig): Promise<{ result: Promise<{ login: string } | null>; state: string }> {
    const result = framedSignInPort(r.deps).signIn();
    await vi.waitFor(() => expect(r.popup.href).toContain("github.com/login/oauth/authorize"));
    return { result, state: new URL(r.popup.href).searchParams.get("state")! };
}

beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
});
afterEach(() => {
    vi.useRealTimers();
});

describe("frame detection (D1)", () => {
    it("is framed only when the window is not the top window", () => {
        const top = {};
        expect(isFramed({ top }, {})).toBe(true);
        const self = {};
        expect(isFramed({ top: self }, self)).toBe(false);
    });
});

describe("framed sign-in start (G1, D4)", () => {
    it("opens the popup before any asynchronous step, then points it at GitHub without navigating the frame", async () => {
        const r = rig();
        const open = r.deps.win.open as unknown as ReturnType<typeof vi.fn>;
        void framedSignInPort(r.deps).signIn();
        // The popup is already open in the same turn as the click.
        expect(open).toHaveBeenCalledTimes(1);
        expect(r.popup.href).toBe("about:blank");
        await vi.waitFor(() => expect(r.popup.href).toContain("github.com/login/oauth/authorize"));
        const url = new URL(r.popup.href);
        expect(url.searchParams.get("redirect_uri")).toBe(RETURN);
        expect(url.searchParams.has("scope")).toBe(false);
        expect(JSON.parse(r.frameStorage.session.getItem(PENDING_KEY)!).state).toBe(url.searchParams.get("state"));
        expect(r.deps.win.location.assign).not.toHaveBeenCalled();
    });

    it("asks for the account chooser after a sign out (G17)", async () => {
        const r = rig();
        r.frameStorage.session.setItem(SIGNED_OUT_KEY, "1");
        await startSignIn(r);
        expect(new URL(r.popup.href).searchParams.get("prompt")).toBe("select_account");
    });

    it("stays signed out when the browser blocks the popup", async () => {
        const r = rig();
        (r.deps.win.open as unknown as ReturnType<typeof vi.fn>).mockReturnValue(null);
        expect(await framedSignInPort(r.deps).signIn()).toBeNull();
    });
});

describe("framed sign-in result (G2, G4, G5, G7)", () => {
    it("exchanges the relayed code in the frame, stores the record in the frame's storage and closes the popup", async () => {
        const r = rig();
        r.frameStorage.session.setItem(SIGNED_OUT_KEY, "1");
        const { result, state } = await startSignIn(r);
        r.deliver({ type: RESULT_TYPE, code: "c1", state });
        expect(await result).toEqual({ login: "octo" });
        const [url, init] = r.fetchFn.mock.calls[0] as unknown as [string, RequestInit];
        expect(url).toBe("https://api.team.example/auth/exchange");
        expect(JSON.parse(init.body as string)).toMatchObject({ code: "c1", redirect_uri: RETURN });
        expect(JSON.parse(r.frameStorage.local.getItem(RECORD_KEY)!).login).toBe("octo");
        expect(r.frameStorage.session.getItem(PENDING_KEY)).toBeNull();
        expect(r.frameStorage.session.getItem(SIGNED_OUT_KEY)).toBeNull();
        expect(r.popup.closed).toBe(true);
        expect(r.listeners.size).toBe(0);
    });

    it("ignores a result from another origin and keeps waiting (G4)", async () => {
        const r = rig();
        const { result, state } = await startSignIn(r);
        r.deliver({ type: RESULT_TYPE, code: "c1", state }, "https://evil.example");
        await Promise.resolve();
        expect(r.fetchFn).not.toHaveBeenCalled();
        expect(r.frameStorage.local.getItem(RECORD_KEY)).toBeNull();
        expect(r.listeners.size).toBe(1);
        // The real result still works.
        r.deliver({ type: RESULT_TYPE, code: "c1", state });
        expect(await result).toEqual({ login: "octo" });
    });

    it("ignores a result that comes from a window other than the popup this frame opened (G4)", async () => {
        const r = rig();
        const { state } = await startSignIn(r);
        r.deliver({ type: RESULT_TYPE, code: "c1", state }, ORIGIN, { other: "window" });
        r.deliver({ type: RESULT_TYPE, code: "c1", state }, ORIGIN, null);
        await Promise.resolve();
        expect(r.fetchFn).not.toHaveBeenCalled();
        expect(r.frameStorage.local.getItem(RECORD_KEY)).toBeNull();
    });

    it("ignores messages that are not sign-in results", async () => {
        const r = rig();
        await startSignIn(r);
        r.deliver("hello");
        r.deliver({ type: "other", code: "c1", state: "s" });
        r.deliver(null);
        expect(r.fetchFn).not.toHaveBeenCalled();
        expect(r.listeners.size).toBe(1);
    });

    it("stays signed out when the state does not match, calls no backend and uses the attempt up (G5)", async () => {
        const r = rig();
        const { result } = await startSignIn(r);
        r.deliver({ type: RESULT_TYPE, code: "c1", state: "forged" });
        expect(await result).toBeNull();
        expect(r.fetchFn).not.toHaveBeenCalled();
        expect(r.frameStorage.local.getItem(RECORD_KEY)).toBeNull();
        expect(r.frameStorage.session.getItem(PENDING_KEY)).toBeNull();
    });

    it("uses each attempt once: a second result after the first is not exchanged (G5)", async () => {
        const r = rig();
        const { result, state } = await startSignIn(r);
        r.deliver({ type: RESULT_TYPE, code: "c1", state });
        r.deliver({ type: RESULT_TYPE, code: "c2", state });
        await result;
        expect(r.fetchFn).toHaveBeenCalledTimes(1);
    });

    it("stays signed out when consent was denied", async () => {
        const r = rig();
        const { result } = await startSignIn(r);
        r.deliver({ type: RESULT_TYPE, error: true });
        expect(await result).toBeNull();
        expect(r.fetchFn).not.toHaveBeenCalled();
    });

    it("stays signed out when the backend refuses the exchange", async () => {
        const r = rig(() => Response.json({}, { status: 500 }));
        const { result, state } = await startSignIn(r);
        r.deliver({ type: RESULT_TYPE, code: "c1", state });
        expect(await result).toBeNull();
        expect(r.frameStorage.local.getItem(RECORD_KEY)).toBeNull();
    });

    it("makes Sign in usable again when the popup is closed before it reports (D4)", async () => {
        vi.useFakeTimers();
        const r = rig();
        const controller = createSignInController(
            { ...framedSignInPort(r.deps), status: async () => null },
        );
        await vi.advanceTimersByTimeAsync(0);
        controller.start();
        await vi.advanceTimersByTimeAsync(50);
        expect(controller.get().busy).toBe(true);
        r.popup.closed = true;
        // The attempt's SHA-256 digest settles on real time, outside the fake clock. Under load it can
        // land after a fixed advance, so wait for the result and keep the fake clock moving.
        await vi.waitFor(() => expect(controller.get()).toMatchObject({ busy: false, login: null, notice: true }), { timeout: 10_000, interval: 100 });
        // The next attempt replaces the unused one.
        r.popup.closed = false;
        controller.start();
        await vi.advanceTimersByTimeAsync(50);
        expect(controller.get().busy).toBe(true);
    });
});

describe("popup relay (G6)", () => {
    function popupWin(href: string, opener: PopupWin["opener"]): { win: PopupWin; replace: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn> } {
        const replace = vi.fn();
        const close = vi.fn();
        const win = { location: { href, origin: ORIGIN, assign: vi.fn() }, history: { replaceState: replace }, opener, close } as unknown as PopupWin;
        return { win, replace, close };
    }

    it("posts the code and state to the opener, addressed to the web view's own origin only, then closes", () => {
        const post = vi.fn();
        const { win, replace, close } = popupWin(`${RETURN}?code=c1&state=s1`, { postMessage: post });
        expect(relayPopupReturn(win, window.sessionStorage)).toBe(true);
        expect(post).toHaveBeenCalledWith({ type: RESULT_TYPE, code: "c1", state: "s1" }, ORIGIN);
        expect(replace).toHaveBeenCalledWith(null, "", RETURN);
        expect(close).toHaveBeenCalled();
        // The popup holds no token and keeps no sign-in or pending attempt.
        expect(localStorage.length).toBe(0);
        expect(sessionStorage.length).toBe(0);
    });

    it("relays a denied sign-in as an error without a code", () => {
        const post = vi.fn();
        const { win } = popupWin(`${RETURN}?error=access_denied&state=s1`, { postMessage: post });
        expect(relayPopupReturn(win, window.sessionStorage)).toBe(true);
        expect(post).toHaveBeenCalledWith({ type: RESULT_TYPE, error: true }, ORIGIN);
    });

    it("does not relay without an opener, or on an ordinary load", () => {
        const post = vi.fn();
        expect(relayPopupReturn(popupWin(`${RETURN}?code=c1&state=s1`, null).win, window.sessionStorage)).toBe(false);
        expect(relayPopupReturn(popupWin(RETURN, { postMessage: post }).win, window.sessionStorage)).toBe(false);
        expect(post).not.toHaveBeenCalled();
    });

    it("does not relay a full-page sign-in that holds its own pending attempt", () => {
        const post = vi.fn();
        sessionStorage.setItem(PENDING_KEY, "{}");
        expect(relayPopupReturn(popupWin(`${RETURN}?code=c1&state=s1`, { postMessage: post }).win, window.sessionStorage)).toBe(false);
        expect(post).not.toHaveBeenCalled();
    });
});

describe("end to end: frame and popup", () => {
    it("signs the person in through the relay, and the sign-in is there for the next load (G2)", async () => {
        const r = rig();
        const { result, state } = await startSignIn(r);
        // GitHub returns the popup to the existing return address, and the popup relays.
        const popupWin = {
            location: { href: `${RETURN}?code=c9&state=${state}`, origin: ORIGIN, assign: vi.fn() },
            history: { replaceState: vi.fn() },
            opener: { postMessage: (data: unknown, target: string) => r.deliver(data, target) },
            close: () => r.popup.close(),
        } as unknown as PopupWin;
        // The popup's own session storage is empty, so it relays.
        expect(relayPopupReturn(popupWin, { getItem: () => null } as unknown as Storage)).toBe(true);
        expect(await result).toEqual({ login: "octo" });
        // A reloaded frame reads the same record from its own storage.
        const reloaded = framedSignInPort(r.deps, undefined);
        expect(await reloaded.status()).toBe("octo");
    });
});
