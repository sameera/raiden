import { describe, expect, it } from "vitest";
import { webSavedCopies } from "./savedcopy.ts";

describe("the web view's saved Grooming copies", () => {
    it("carries the build stamp it was made for (253:G4)", () => {
        expect(webSavedCopies("build-9").build).toBe("build-9");
    });

    it("fails every call when the browser has no database, so Grooming works as today (253:G5)", async () => {
        const store = webSavedCopies("b", undefined);
        const none = { ...globalThis, indexedDB: undefined };
        expect(none.indexedDB).toBeUndefined();
        await expect(store.get("k")).rejects.toThrow();
        await expect(store.put("k", 1)).rejects.toThrow();
        await expect(store.keys()).rejects.toThrow();
    });
});
