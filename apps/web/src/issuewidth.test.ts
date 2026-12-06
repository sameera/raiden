// @vitest-environment jsdom
// Epic #229, story #231, G8: the Issue View sheet's width is kept by the web view's preferences.
// The extension shows this same web view in its frame, so it keeps the width the same way.
import { describe, expect, it } from "vitest";
import { webPreferences } from "./prefs.ts";

function memory(): Storage {
    const map: Map<string, string> = new Map();
    return {
        getItem: (k: string) => map.get(k) ?? null,
        setItem: (k: string, v: string) => void map.set(k, v),
        removeItem: (k: string) => void map.delete(k),
        clear: () => map.clear(),
        key: (i: number) => Array.from(map.keys())[i] ?? null,
        get length(): number {
            return map.size;
        },
    } as Storage;
}

describe("the Issue View width preference", () => {
    it("is stored under its own key and read back after a reload", async () => {
        const storage: Storage = memory();
        await webPreferences(storage).set("groomIssueWidth", 584);
        expect(storage.getItem("raiden:groomIssueWidth")).toBe("584");
        expect(storage.getItem("raiden:groomSheetWidth")).toBeNull();
        expect(await webPreferences(storage).get("groomIssueWidth")).toBe(584);
    });
});
