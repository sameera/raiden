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

function fakeStore(): AddressStore & { writes: number } {
    const store = {
        writes: 0,
        read: async () => saved,
        write: async () => {
            store.writes += 1;
        },
    };
    return store;
}

async function show(hash: string, store: AddressStore = fakeStore()): Promise<void> {
    if (!root) {
        root = document.createElement("div");
        document.body.append(root);
    }
    await act(async () => {
        render(<FramePage store={store} hash={hash} />, root!);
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
    it("shows nothing for an owner with no saved address", async () => {
        await show("#repo=nobody/widgets&theme=light");
        expect(frame()).toBeNull();
    });
    it("shows nothing for a missing or malformed repository (G8)", async () => {
        for (const hash of ["", "#theme=dark", "#repo=acme", "#repo=acme/a/b", "#repo=../x"]) {
            await show(hash);
            expect(frame()).toBeNull();
        }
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
