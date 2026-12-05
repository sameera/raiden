import { describe, expect, it, vi } from "vitest";
import { closeStorageToContentScripts } from "./access.ts";

describe("closing extension storage to content scripts", () => {
    it("sets local storage to trusted contexts only", async () => {
        const setAccessLevel = vi.fn(async () => undefined);
        expect(await closeStorageToContentScripts({ setAccessLevel })).toBe(true);
        expect(setAccessLevel).toHaveBeenCalledWith({ accessLevel: "TRUSTED_CONTEXTS" });
    });
    it("reports a call that fails instead of failing silently (R1)", async () => {
        const log = vi.fn();
        const failing = { setAccessLevel: async () => Promise.reject(new Error("no")) };
        expect(await closeStorageToContentScripts(failing, log)).toBe(false);
        expect(log).toHaveBeenCalledOnce();
    });
    it("reports missing storage", async () => {
        const log = vi.fn();
        expect(await closeStorageToContentScripts(undefined, log)).toBe(false);
        expect(log).toHaveBeenCalledOnce();
    });
});
