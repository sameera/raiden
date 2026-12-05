// @vitest-environment jsdom
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountApp } from "./mount.tsx";
import { createSignInController, type SignInPort } from "./signin.ts";

let root: HTMLElement;
let unmount: () => void;

beforeEach(() => {
    root = document.createElement("div");
    document.body.append(root);
    vi.stubGlobal("fetch", vi.fn());
});
afterEach(() => {
    unmount();
    root.remove();
    vi.unstubAllGlobals();
});

async function open(port: SignInPort, banner: boolean): Promise<void> {
    await act(async () => {
        unmount = await mountApp(root, {
            css: "",
            banner: banner ? { icon: "raiden-128x.png" } : undefined,
            signIn: createSignInController(port),
            repoUrl: "https://github.com/acme/widgets",
        });
    });
}
const signOutButton = (): HTMLButtonElement | undefined =>
    Array.from(root.querySelectorAll<HTMLButtonElement>(".rd-nav__account button")).find((b) => b.textContent?.trim() === "Sign out");

describe("Sign out in the sidebar when there is no banner (D5, G12, G13, G16)", () => {
    it("shows the username and Sign out when the host supplies a sign-out step", async () => {
        const signOut = vi.fn(() => new Promise<void>(() => undefined));
        await open({ status: async () => "octo", signIn: async () => null, signOut }, false);
        expect(root.querySelector(".rd-banner")).toBeNull();
        expect(root.querySelector(".rd-nav__user")!.textContent).toBe("octo");
        await act(async () => signOutButton()!.click());
        expect(signOut).toHaveBeenCalledTimes(1);
    });

    it("shows the username and no Sign out when the host supplies no step, as the extension does", async () => {
        await open({ status: async () => "octo", signIn: async () => null }, false);
        expect(root.querySelector(".rd-nav__user")!.textContent).toBe("octo");
        expect(signOutButton()).toBeUndefined();
    });

    it("keeps Sign out out of the sidebar when the banner shows, where the avatar menu holds it", async () => {
        await open({ status: async () => "octo", signIn: async () => null, signOut: async () => undefined }, true);
        expect(root.querySelector(".rd-nav__user")).toBeNull();
        expect(signOutButton()).toBeUndefined();
        expect(root.querySelector("button.rd-banner__avatar")).not.toBeNull();
    });

    it("shows no Sign out on the sign-in screen", async () => {
        await open({ status: async () => null, signIn: async () => null, signOut: async () => undefined }, false);
        expect(root.querySelector(".rd-sign-in")).not.toBeNull();
        expect(signOutButton()).toBeUndefined();
    });
});
