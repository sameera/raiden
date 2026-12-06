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
    Array.from(root.querySelectorAll<HTMLButtonElement>(".rd-main button")).find((b) => b.textContent?.trim() === "Sign Out from Raiden");

async function openSettings(): Promise<void> {
    await act(async () => root.querySelector<HTMLButtonElement>('button[aria-label="Settings"]')!.click());
}

describe("Sign out in Settings when there is no banner", () => {
    it("shows the username and offers Raiden sign-out in Settings", async () => {
        const signOut = vi.fn(() => new Promise<void>(() => undefined));
        await open({ status: async () => "octo", signIn: async () => null, signOut }, false);
        expect(root.querySelector(".rd-banner")).toBeNull();
        expect(root.querySelector(".rd-nav__user")!.textContent).toBe("octo");
        expect(signOutButton()).toBeUndefined();
        expect(root.querySelector(".rd-nav__account button")).toBeNull();
        await openSettings();
        expect(root.querySelector(".rd-main")!.textContent).toContain("You’ll stay signed in to GitHub.");
        await act(async () => signOutButton()!.click());
        expect(signOut).toHaveBeenCalledTimes(1);
    });

    it("shows the username and no Sign out when the host supplies no step", async () => {
        await open({ status: async () => "octo", signIn: async () => null }, false);
        expect(root.querySelector(".rd-nav__user")!.textContent).toBe("octo");
        await openSettings();
        expect(signOutButton()).toBeUndefined();
    });

    it("keeps Sign out in the avatar menu when the banner shows", async () => {
        await open({ status: async () => "octo", signIn: async () => null, signOut: async () => undefined }, true);
        expect(root.querySelector(".rd-nav__user")).toBeNull();
        await openSettings();
        expect(signOutButton()).toBeUndefined();
        expect(root.querySelector("button.rd-banner__avatar")).not.toBeNull();
    });

    it("shows no Sign out on the sign-in screen", async () => {
        await open({ status: async () => null, signIn: async () => null, signOut: async () => undefined }, false);
        expect(root.querySelector(".rd-sign-in")).not.toBeNull();
        expect(signOutButton()).toBeUndefined();
    });
});
