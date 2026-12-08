// @vitest-environment jsdom
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import type { SavedAddresses } from "@raiden/shared";
import type { AddressStore } from "./addresses.ts";
import { FramePage } from "./frame-page.tsx";

let root: HTMLElement | undefined;
afterEach(() => {
    if (root) {
        render(null, root);
        root.remove();
        root = undefined;
    }
});

const saved: SavedAddresses = {
    acme: { owner: "Acme", address: "https://web.acme.example/app/" },
    beta: { owner: "beta", address: "https://web.acme.example/app/" },
    gamma: { owner: "gamma", address: "http://localhost:8080/" },
};

function fakeStore(initial: SavedAddresses = saved): AddressStore & {
    writes: number;
    current: SavedAddresses;
    change(next: SavedAddresses): void;
    watchers: Set<() => void>;
} {
    const store = {
        writes: 0,
        current: initial,
        watchers: new Set<() => void>(),
        read: async () => store.current,
        write: async () => {
            store.writes += 1;
        },
        watch: (onChange: () => void) => {
            store.watchers.add(onChange);
            return () => void store.watchers.delete(onChange);
        },
        change(next: SavedAddresses) {
            store.current = next;
            store.watchers.forEach((w) => w());
        },
    };
    return store;
}

const opened: string[] = [];
async function show(hash: string, store: AddressStore = fakeStore(), builtIn: SavedAddresses = {}): Promise<void> {
    if (!root) {
        root = document.createElement("div");
        document.body.append(root);
    }
    await act(async () => {
        render(<FramePage store={store} builtIn={builtIn} hash={hash} connect={(owner) => void opened.push(owner)} />, root!);
    });
}
const frame = (): HTMLIFrameElement | null => root!.querySelector("iframe");

describe("frame page", () => {
    it("frames the web view saved for the owner, with the fragment copied on unchanged (G5)", async () => {
        await show("#repo=acme/widgets&theme=dark");
        expect(frame()!.getAttribute("src")).toBe("https://web.acme.example/app/#repo=acme/widgets&theme=dark");
    });
    it("matches the owner without regard to letter case", async () => {
        await show("#repo=ACME/widgets&theme=light");
        expect(frame()!.getAttribute("src")).toBe("https://web.acme.example/app/#repo=ACME/widgets&theme=light");
    });
    it("shows a prompt that names the owner, with one Connect button and no web view, when the owner has no address (G6)", async () => {
        await show("#repo=nobody/widgets&theme=light");
        expect(frame()).toBeNull();
        expect(root!.textContent).toContain("nobody");
        expect(root!.querySelectorAll("button")).toHaveLength(1);
        expect(root!.querySelector("button")!.textContent).toBe("Connect");
    });
    it("hands the owner to the settings page when Connect is pressed", async () => {
        opened.length = 0;
        await show("#repo=nobody/widgets&theme=light");
        await act(async () => {
            root!.querySelector("button")!.click();
        });
        expect(opened).toEqual(["nobody"]);
    });
    it("shows neither the web view nor the prompt for a missing or malformed repository (G8)", async () => {
        for (const hash of ["", "#theme=dark", "#repo=acme", "#repo=acme/a/b", "#repo=../x"]) {
            await show(hash);
            expect(frame()).toBeNull();
            expect(root!.querySelector("button")).toBeNull();
        }
    });
    it("follows a save, a replace and a remove for the owner without a reload (G7)", async () => {
        const store = fakeStore({});
        await show("#repo=acme/widgets&theme=light", store);
        expect(root!.querySelector("button")).not.toBeNull();
        await act(async () => store.change({ acme: { owner: "acme", address: "https://one.example/" } }));
        expect(frame()!.getAttribute("src")).toBe("https://one.example/#repo=acme/widgets&theme=light");
        expect(root!.querySelector("button")).toBeNull();
        await act(async () => store.change({ acme: { owner: "acme", address: "https://two.example/" } }));
        expect(frame()!.getAttribute("src")).toBe("https://two.example/#repo=acme/widgets&theme=light");
        await act(async () => store.change({}));
        expect(frame()).toBeNull();
        expect(root!.querySelector("button")).not.toBeNull();
    });
    it("frames a built-in address for an owner with no saved entry", async () => {
        const builtIn = { delta: { owner: "delta", address: "https://built.example/" } };
        await show("#repo=Delta/widgets&theme=light", fakeStore({}), builtIn);
        expect(frame()!.getAttribute("src")).toBe("https://built.example/#repo=Delta/widgets&theme=light");
    });
    it("frames the saved address when it replaces a built-in one", async () => {
        const builtIn = { acme: { owner: "acme", address: "https://built.example/" } };
        await show("#repo=acme/widgets&theme=light", fakeStore(), builtIn);
        expect(frame()!.getAttribute("src")!.startsWith("https://web.acme.example/app/#")).toBe(true);
    });
    it("stops following changes when it goes away", async () => {
        const store = fakeStore();
        await show("#repo=acme/widgets&theme=light", store);
        expect(store.watchers.size).toBe(1);
        await act(async () => {
            render(null, root!);
        });
        expect(store.watchers.size).toBe(0);
    });
    it("never takes a web view address from its own address (G12)", async () => {
        await show("#repo=nobody/widgets&theme=light&url=https://evil.example&address=https://evil.example");
        expect(frame()).toBeNull();
        await show("#repo=acme/widgets&theme=light&url=https://evil.example");
        expect(frame()!.getAttribute("src")!.startsWith("https://web.acme.example/app/#")).toBe(true);
    });
    it("updates the same frame in place for a repository or theme change, or an owner with the same address (G9, G10)", async () => {
        await show("#repo=acme/widgets&theme=light");
        const first: HTMLIFrameElement = frame()!;
        await show("#repo=acme/other&theme=light");
        await show("#repo=acme/other&theme=dark");
        await show("#repo=beta/thing&theme=dark");
        expect(frame()).toBe(first);
        expect(first.getAttribute("src")).toBe("https://web.acme.example/app/#repo=beta/thing&theme=dark");
    });
    it("loads the other web view when the owner's address differs", async () => {
        await show("#repo=acme/widgets&theme=light");
        await show("#repo=gamma/widgets&theme=light");
        expect(frame()!.getAttribute("src")).toBe("http://localhost:8080/#repo=gamma/widgets&theme=light");
    });
    it("only reads the saved addresses (G15)", async () => {
        const store = fakeStore();
        await show("#repo=acme/widgets&theme=light", store);
        expect(store.writes).toBe(0);
    });
});
