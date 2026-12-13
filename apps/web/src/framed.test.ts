// @vitest-environment jsdom
import { act } from "preact/test-utils";
import { createSignInController, type GitHubGateway } from "@raiden/app";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { boot, HOST_ID } from "./boot.ts";
import { webPreferences } from "./prefs.ts";

const host = (): HTMLElement => document.getElementById(HOST_ID)!;
const shadow = (): ShadowRoot => host().shadowRoot!;
let unmount: (() => void) | undefined;
let dark: boolean = false;
let requests: string[] = [];

function signedIn() {
    return createSignInController({ status: async () => "octo", signIn: async () => null });
}

const gateway: GitHubGateway = {
    async request(request) {
        requests.push(JSON.stringify(request));
        return { ok: false, kind: "network" };
    },
};

async function open(framed: boolean): Promise<void> {
    await act(async () => {
        unmount = await boot(document, window, { css: ".x{}", prefs: webPreferences(), signIn: signedIn(), gateway, framed });
    });
    await act(async () => undefined);
}

async function setHash(hash: string): Promise<void> {
    await act(async () => {
        window.location.hash = hash;
        window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
}

beforeEach(() => {
    localStorage.clear();
    requests = [];
    document.head.innerHTML = "";
    document.body.innerHTML = "";
    window.location.hash = "";
    dark = false;
    const query = { get matches(): boolean { return dark; }, addEventListener: () => undefined, removeEventListener: () => undefined };
    window.matchMedia = (() => query) as unknown as typeof window.matchMedia;
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    window.location.hash = "";
});

describe("framed web view follows the fragment (D1, D2, D7)", () => {
    it("shows the fragment's repository in the fragment's theme, with no repository list (G8, G10, G11)", async () => {
        dark = false;
        window.location.hash = "#repo=acme/widgets&theme=dark";
        await open(true);
        expect(host().getAttribute("data-theme")).toBe("dark");
        expect(shadow().querySelector(".rd-pick-prompt")).toBeNull();
        const sent: string = requests.join("\n");
        expect(sent).toContain("widgets");
        // No repository list is requested or stored, and the repository menu is absent.
        expect(sent).not.toContain("/installation");
        expect(localStorage.getItem("raiden:repositories")).toBeNull();
        expect(localStorage.getItem("raiden:repository")).toBeNull();
        expect(shadow().querySelector(".rd-banner")).toBeNull();
    });

    it("shows the no-repository state for a missing or malformed repository (G8)", async () => {
        window.location.hash = "#repo=nonsense&theme=light";
        await open(true);
        expect(shadow().querySelector(".rd-pick-prompt")).not.toBeNull();
    });

    it("uses the system preference only when the fragment names no valid theme (G10)", async () => {
        dark = true;
        window.location.hash = "#repo=acme/widgets&theme=auto";
        await open(true);
        expect(host().getAttribute("data-theme")).toBe("dark");
        await setHash("#repo=acme/widgets&theme=light");
        expect(host().getAttribute("data-theme")).toBe("light");
    });

    it("shows a new repository and theme when the fragment changes, without a reload (G9)", async () => {
        window.location.hash = "#repo=acme/widgets&theme=light";
        await open(true);
        expect(host().getAttribute("data-theme")).toBe("light");
        requests = [];
        const element: HTMLElement = host();
        await setHash("#repo=acme/gadgets&theme=dark");
        await vi.waitFor(() => expect(requests.join("\n")).toContain("gadgets"));
        expect(host().getAttribute("data-theme")).toBe("dark");
        expect(host()).toBe(element);
        await setHash("#theme=dark");
        expect(shadow().querySelector(".rd-pick-prompt")).not.toBeNull();
    });
});

describe("framed layout (D5, G12, G13)", () => {
    it("shows the username in the sidebar and signs out from Settings", async () => {
        const signOut = vi.fn(async () => undefined);
        window.location.hash = "#repo=acme/widgets&theme=light";
        await act(async () => {
            unmount = await boot(document, window, {
                css: ".x{}",
                prefs: webPreferences(),
                gateway,
                framed: true,
                signIn: createSignInController({ status: async () => "octo", signIn: async () => null, signOut }),
            });
        });
        await act(async () => undefined);
        expect(shadow().querySelector(".rd-banner")).toBeNull();
        expect(shadow().querySelector(".rd-nav__user")!.textContent).toBe("octo");
        expect(shadow().querySelector(".rd-nav__account button")).toBeNull();
        await act(async () => shadow().querySelector<HTMLButtonElement>('button[aria-label="Settings"]')!.click());
        const button = Array.from(shadow().querySelectorAll<HTMLButtonElement>(".rd-main button")).find((b) => b.textContent?.trim() === "Sign Out from Raiden");
        await act(async () => button!.click());
        expect(signOut).toHaveBeenCalledTimes(1);
    });
});

describe("web view outside a frame ignores the fragment (G15)", () => {
    it("keeps its banner, system theme and no fragment repository", async () => {
        dark = false;
        window.location.hash = "#repo=acme/widgets&theme=dark";
        await open(false);
        expect(host().getAttribute("data-theme")).toBe("light");
        expect(requests.join("\n")).not.toContain("widgets");
        await setHash("#repo=acme/gadgets&theme=dark");
        expect(host().getAttribute("data-theme")).toBe("light");
        expect(requests.join("\n")).not.toContain("gadgets");
        expect(shadow().querySelector(".rd-banner")).not.toBeNull();
    });
});

describe("the Raiden Project indicator's icon (epic #291, story #294)", () => {
    const onRaiden: GitHubGateway = {
        async request(request) {
            requests.push(JSON.stringify(request));
            return { ok: true, status: 200, body: { onRaiden: true } };
        },
    };
    async function openOn(framed: boolean): Promise<void> {
        window.location.hash = "#repo=acme/widgets";
        await act(async () => {
            unmount = await boot(document, window, { css: ".x{}", prefs: webPreferences(), signIn: signedIn(), gateway: onRaiden, framed });
        });
        await act(async () => await new Promise((resolve) => setTimeout(resolve, 0)));
        await act(async () => await new Promise((resolve) => setTimeout(resolve, 0)));
    }

    it("supplies the Raiden icon inside a frame, where no banner shows (291:G19)", async () => {
        await openOn(true);
        const img = shadow().querySelector<HTMLImageElement>(".rd-eyebrow__mark img");
        expect(img?.getAttribute("src")).toBe("raiden-128x.png");
        expect(img?.getAttribute("alt")).toBe("Raiden Project");
        expect(shadow().querySelector(".rd-banner")).toBeNull();
    });

    it("supplies the same icon whether or not the view is framed (291:G19)", () => {
        const source: string = readFileSync(resolve(__dirname, "boot.ts"), "utf8");
        expect(source).toMatch(/projectIcon:\s*"raiden-128x\.png"/);
        expect(source).not.toMatch(/projectIcon:\s*framed/);
    });

    it("sends the choice read through the gateway to the backend and asks nothing of GitHub's own address (291:G27)", async () => {
        await openOn(true);
        const sent = requests.map((r) => JSON.parse(r) as { to: string; path: string });
        expect(sent.some((r) => r.to === "backend" && r.path === "/grooming/choice")).toBe(true);
    });
});
