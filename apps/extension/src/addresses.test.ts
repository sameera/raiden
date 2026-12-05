import { describe, expect, it } from "vitest";
import { SAVED_ADDRESSES_KEY } from "@raiden/shared";
import { addressStore } from "./addresses.ts";

function fakeLocal(): { data: Record<string, unknown>; local: Parameters<typeof addressStore>[0] } {
    const data: Record<string, unknown> = {};
    return {
        data,
        local: {
            get: async (key: string) => (key in data ? { [key]: data[key] } : {}),
            set: async (items: Record<string, unknown>) => void Object.assign(data, items),
        },
    };
}

describe("address store changes", () => {
    function events() {
        const listeners = new Set<(changes: Record<string, unknown>, area: string) => void>();
        return {
            listeners,
            events: {
                addListener: (l: (changes: Record<string, unknown>, area: string) => void) => void listeners.add(l),
                removeListener: (l: (changes: Record<string, unknown>, area: string) => void) => void listeners.delete(l),
            },
        };
    }
    it("calls back for a change to the saved addresses in local storage only", () => {
        const { listeners, events: e } = events();
        let calls = 0;
        const stop = addressStore(fakeLocal().local, e).watch(() => void (calls += 1));
        const [listener] = [...listeners];
        listener!({ [SAVED_ADDRESSES_KEY]: {} }, "local");
        listener!({ other: {} }, "local");
        listener!({ [SAVED_ADDRESSES_KEY]: {} }, "sync");
        expect(calls).toBe(1);
        stop();
        expect(listeners.size).toBe(0);
    });
});

describe("address store", () => {
    it("reads an empty record when nothing is saved", async () => {
        expect(await addressStore(fakeLocal().local).read()).toEqual({});
    });
    it("keeps every entry in one record under one key", async () => {
        const { data, local } = fakeLocal();
        const store = addressStore(local);
        const saved = { acme: { owner: "Acme", address: "https://a.example/" } };
        await store.write(saved);
        expect(Object.keys(data)).toEqual([SAVED_ADDRESSES_KEY]);
        expect(await store.read()).toEqual(saved);
    });
});
