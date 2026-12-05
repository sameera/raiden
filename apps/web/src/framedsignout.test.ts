// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSignInController } from "@raiden/app";
import { PENDING_KEY, RECORD_KEY, SIGNED_OUT_KEY, webSignInPort, type WebSignInDeps } from "./signin.ts";

const RETURN: string = "https://raiden.team.example/app/";
const settings = { clientId: "Iv1.x", backendUrl: "https://api.team.example" };

function rig(href: string, keepFragment: boolean) {
    const assign = vi.fn();
    const reload = vi.fn();
    const deps: WebSignInDeps = {
        settings,
        returnUrl: RETURN,
        win: { location: { href, assign, reload }, history: { replaceState: vi.fn() } },
        local: window.localStorage,
        session: window.sessionStorage,
        fetch: vi.fn() as unknown as typeof fetch,
        locks: null,
        keepFragment,
    };
    return { deps, assign, reload };
}

beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem(RECORD_KEY, JSON.stringify({ accessToken: "at", login: "octo" }));
    localStorage.setItem("raiden:repository", "x");
    localStorage.setItem("raiden:repositories", "x");
    sessionStorage.setItem(PENDING_KEY, "{}");
});

describe("framed Sign out (D6, G14, G17)", () => {
    it("removes the same values as today, sets the marker and reloads the frame in place with the fragment kept", async () => {
        const r = rig(`${RETURN}#repo=acme/widgets&theme=dark`, true);
        await webSignInPort(r.deps).signOut!();
        expect(localStorage.getItem(RECORD_KEY)).toBeNull();
        expect(localStorage.getItem("raiden:repository")).toBeNull();
        expect(localStorage.getItem("raiden:repositories")).toBeNull();
        expect(sessionStorage.getItem(PENDING_KEY)).toBeNull();
        expect(sessionStorage.getItem(SIGNED_OUT_KEY)).not.toBeNull();
        // Same address with the same fragment: a navigation would not reload, so it reloads.
        expect(r.reload).toHaveBeenCalledTimes(1);
        expect(r.assign).not.toHaveBeenCalled();
    });

    it("goes to its own address with the fragment when it is on another path or query", async () => {
        const r = rig(`${RETURN}index.html?x=1#repo=acme/widgets&theme=light`, true);
        await webSignInPort(r.deps).signOut!();
        expect(r.assign).toHaveBeenCalledWith(`${RETURN}#repo=acme/widgets&theme=light`);
        expect(r.reload).not.toHaveBeenCalled();
    });

    it("sends no request and takes no token to the address", async () => {
        const r = rig(`${RETURN}#repo=acme/widgets`, true);
        await webSignInPort(r.deps).signOut!();
        expect(r.deps.fetch).not.toHaveBeenCalled();
        expect(JSON.stringify([...r.assign.mock.calls])).not.toMatch(/"at"|octo/);
    });

    it("outside a frame still reloads at its own address without the fragment (G15)", async () => {
        const r = rig(`${RETURN}?x=1#h`, false);
        await webSignInPort(r.deps).signOut!();
        expect(r.assign).toHaveBeenCalledWith(RETURN);
        expect(r.reload).not.toHaveBeenCalled();
    });

    it("the controller shows the sign-in screen state at once and offers the step", async () => {
        const r = rig(`${RETURN}#repo=acme/widgets`, true);
        const controller = createSignInController(webSignInPort(r.deps, { status: async () => "octo" }));
        await vi.waitFor(() => expect(controller.get().login).toBe("octo"));
        controller.signOut!();
        expect(controller.get()).toMatchObject({ login: null, signedOut: true });
        await vi.waitFor(() => expect(r.reload).toHaveBeenCalled());
    });
});
