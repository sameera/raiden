// @vitest-environment jsdom
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import type { SavedAddresses } from "@raiden/shared";
import type { AddressStore } from "./addresses.ts";
import { SettingsPage, ownerHint } from "./settings-page.tsx";

let root: HTMLElement;
afterEach(() => {
    render(null, root);
    root.remove();
});

function fakeStore(initial: SavedAddresses = {}): AddressStore & { saved: SavedAddresses; writes: number } {
    const store = {
        saved: initial,
        writes: 0,
        read: async () => store.saved,
        write: async (next: SavedAddresses) => {
            store.saved = next;
            store.writes += 1;
        },
        watch: () => () => undefined,
    };
    return store;
}

async function open(store: AddressStore, owner?: string, builtIn: SavedAddresses = {}): Promise<void> {
    root = document.createElement("div");
    document.body.append(root);
    await act(async () => {
        render(<SettingsPage store={store} builtIn={builtIn} owner={owner} />, root);
    });
}

async function type(id: string, value: string): Promise<void> {
    const input = root.querySelector<HTMLInputElement>(`#${id}`)!;
    await act(async () => {
        input.value = value;
        input.dispatchEvent(new Event("input", { bubbles: true }));
    });
}
const press = async (button: HTMLElement | null): Promise<void> => {
    await act(async () => {
        button!.click();
    });
};
const save = (): HTMLElement | null => root.querySelector<HTMLElement>("button[type=submit]");
const rows = (): string[] => [...root.querySelectorAll("li")].map((li) => li.textContent ?? "");
const alert = (): string => root.querySelector("[role=alert]")?.textContent ?? "";

const acme: SavedAddresses = { acme: { owner: "Acme", address: "https://a.example/" } };

describe("settings page", () => {
    it("lists each owner with its address and a Remove button", async () => {
        await open(fakeStore({ ...acme, beta: { owner: "beta", address: "http://localhost:8080/" } }));
        expect(rows()).toEqual(["Acmehttps://a.example/Remove", "betahttp://localhost:8080/Remove"]);
    });
    it("saves an owner with an https address", async () => {
        const store = fakeStore();
        await open(store);
        await type("rd-settings-owner", "Acme");
        await type("rd-settings-address", "https://a.example");
        await press(save());
        expect(store.saved).toEqual({ acme: { owner: "Acme", address: "https://a.example/" } });
        expect(rows()).toHaveLength(1);
        expect(alert()).toBe("");
    });
    it("saves an address on localhost", async () => {
        const store = fakeStore();
        await open(store);
        await type("rd-settings-owner", "acme");
        await type("rd-settings-address", "http://localhost:3000");
        await press(save());
        expect(store.saved.acme.address).toBe("http://localhost:3000/");
    });
    it("saves nothing for an address that is not https or localhost, and says why", async () => {
        const store = fakeStore();
        await open(store);
        await type("rd-settings-owner", "acme");
        await type("rd-settings-address", "http://a.example");
        await press(save());
        expect(store.writes).toBe(0);
        expect(alert()).toMatch(/https/);
    });
    it("saves nothing for an address with credentials, and says why", async () => {
        const store = fakeStore();
        await open(store);
        await type("rd-settings-owner", "acme");
        await type("rd-settings-address", "https://me:pw@a.example");
        await press(save());
        expect(store.writes).toBe(0);
        expect(alert()).toMatch(/user name or password/);
    });
    it("saves nothing for an owner that is not a GitHub owner name", async () => {
        const store = fakeStore();
        await open(store);
        await type("rd-settings-owner", "acme/widgets");
        await type("rd-settings-address", "https://a.example");
        await press(save());
        expect(store.writes).toBe(0);
        expect(alert()).toMatch(/owner name/);
    });
    it("names the current address when the owner already has one, whatever the letter case, and saving replaces it", async () => {
        const store = fakeStore(acme);
        await open(store);
        await type("rd-settings-owner", "ACME");
        expect(root.querySelector("[role=status]")?.textContent).toContain("https://a.example/");
        await type("rd-settings-address", "https://b.example");
        await press(save());
        expect(Object.keys(store.saved)).toEqual(["acme"]);
        expect(store.saved.acme).toEqual({ owner: "ACME", address: "https://b.example/" });
    });
    it("removes only the chosen owner and says that the person stays signed in", async () => {
        const store = fakeStore({ ...acme, beta: { owner: "beta", address: "https://b.example/" } });
        await open(store);
        expect(root.textContent).toMatch(/stay signed in/);
        expect(root.textContent).toMatch(/open Settings in the Raiden tab and sign out first/);
        await press(root.querySelector<HTMLElement>("button[aria-label='Remove the address for Acme']"));
        expect(Object.keys(store.saved)).toEqual(["beta"]);
        expect(rows()).toHaveLength(1);
    });
    it("fills the owner from the hint and saves nothing on load", async () => {
        const store = fakeStore();
        await open(store, "acme");
        expect(root.querySelector<HTMLInputElement>("#rd-settings-owner")!.value).toBe("acme");
        expect(store.writes).toBe(0);
    });
    it("names the current address for a hinted owner that already has one", async () => {
        await open(fakeStore(acme), "acme");
        expect(root.querySelector("[role=status]")?.textContent).toContain("https://a.example/");
    });
});

describe("settings page with built-in addresses", () => {
    const builtIn: SavedAddresses = {
        acme: { owner: "acme", address: "https://built.example/" },
        delta: { owner: "delta", address: "https://delta.example/" },
    };
    const removeButton = (owner: string): HTMLElement | null =>
        root.querySelector<HTMLElement>(`button[aria-label='Remove the address for ${owner}']`);

    it("lists a built-in entry with a Built in label and no Remove button", async () => {
        await open(fakeStore(), undefined, builtIn);
        expect(rows()).toEqual(["acmehttps://built.example/Built in", "deltahttps://delta.example/Built in"]);
        expect(root.querySelector("button[aria-label^=Remove]")).toBeNull();
    });
    it("mentions built-in addresses in the intro only when there are any", async () => {
        await open(fakeStore(), undefined, builtIn);
        expect(root.querySelector("p")!.textContent).toMatch(/built-in/);
        render(null, root);
        root.remove();
        await open(fakeStore());
        expect(root.querySelector("p")!.textContent).not.toMatch(/built-in/);
    });
    it("shows a saved address in place of the built-in one, says so, and keeps Remove", async () => {
        await open(fakeStore({ acme: { owner: "Acme", address: "https://mine.example/" } }), undefined, builtIn);
        expect(rows()[0]).toContain("https://mine.example/");
        expect(rows()[0]).toContain("Replaces the built-in address https://built.example/");
        expect(rows()[0]).not.toContain("Built in");
        expect(removeButton("Acme")).not.toBeNull();
    });
    it("returns to the built-in address when the override is removed, and says so", async () => {
        const store = fakeStore({ acme: { owner: "acme", address: "https://mine.example/" } });
        await open(store, undefined, builtIn);
        await press(removeButton("acme"));
        expect(store.saved).toEqual({});
        expect(rows()[0]).toBe("acmehttps://built.example/Built in");
        expect(root.textContent).toContain("uses the built-in address https://built.example/ again");
    });
    it("names the built-in address when the owner has one, and saving writes only the saved entry", async () => {
        const store = fakeStore();
        await open(store, undefined, builtIn);
        await type("rd-settings-owner", "ACME");
        expect(root.querySelector("[role=status]")?.textContent).toContain("https://built.example/");
        await type("rd-settings-address", "https://b.example");
        await press(save());
        expect(store.saved).toEqual({ acme: { owner: "ACME", address: "https://b.example/" } });
    });
    it("never writes the built-in addresses to storage", async () => {
        const store = fakeStore();
        await open(store, undefined, builtIn);
        expect(store.writes).toBe(0);
    });
});

describe("owner hint", () => {
    it("reads a valid owner from the page address", () => {
        expect(ownerHint("?owner=acme")).toBe("acme");
    });
    it("drops a missing or malformed owner", () => {
        expect(ownerHint("")).toBe("");
        expect(ownerHint("?owner=<script>")).toBe("");
        expect(ownerHint("?owner=a/b")).toBe("");
    });
});
