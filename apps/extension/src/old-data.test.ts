import { describe, expect, it, vi } from "vitest";
import { OLD_SIGN_IN_KEYS, clearOldSignInData, type OldDataStorage } from "./old-data.ts";

function memory(initial: Record<string, unknown>): OldDataStorage & { data: Record<string, unknown>; remove: ReturnType<typeof vi.fn> } {
    const data: Record<string, unknown> = { ...initial };
    return {
        data,
        get: async (keys: string[]) => Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]])),
        remove: vi.fn(async (keys: string[]) => {
            for (const k of keys) {
                delete data[k];
            }
        }),
    };
}

const oldInstall: Record<string, unknown> = {
    "raiden.signin": { accessToken: "ghu_access", refreshToken: "ghr_refresh", login: "ada", expiresAt: 1 },
    sidebarCollapsed: true,
    groomBacklogWidth: 300,
    groomSheetWidth: 400,
    groomBandFilters: { open: true },
    repository: { login: "ada", owner: "o", name: "n", url: "https://github.com/o/n" },
    repositories: { login: "ada", repos: [] },
};
const map: Record<string, unknown> = { webViewAddresses: { o: "https://raiden.example.com" } };

describe("clearing old sign-in data", () => {
    it("deletes the sign-in record and every old preference (G10)", async () => {
        const storage = memory({ ...oldInstall });
        expect(await clearOldSignInData(storage)).toBe(true);
        expect(Object.keys(storage.data)).toEqual([]);
    });
    it("leaves no value that holds a token, even beside other keys (G11)", async () => {
        const storage = memory({ ...oldInstall, ...map });
        await clearOldSignInData(storage);
        expect(JSON.stringify(storage.data)).not.toMatch(/ghu_|ghr_|accessToken|refreshToken/);
    });
    it("names every key an old install wrote (R3)", () => {
        expect([...OLD_SIGN_IN_KEYS].sort()).toEqual(Object.keys(oldInstall).sort());
    });
    it("keeps the connection map and any other key, and a second run changes nothing (G12)", async () => {
        const storage = memory({ ...oldInstall, ...map, future: 1 });
        await clearOldSignInData(storage);
        expect(storage.data).toEqual({ ...map, future: 1 });
        storage.remove.mockClear();
        await clearOldSignInData(storage);
        expect(storage.data).toEqual({ ...map, future: 1 });
        expect(storage.remove).not.toHaveBeenCalled();
    });
    it("starts without error and writes nothing on empty storage (G13)", async () => {
        const storage = memory({});
        expect(await clearOldSignInData(storage)).toBe(true);
        expect(storage.remove).not.toHaveBeenCalled();
        expect(storage.data).toEqual({});
    });
    it("logs a failure and reports false", async () => {
        const log = vi.fn();
        const failing: OldDataStorage = { get: async () => Promise.reject(new Error("no")), remove: async () => undefined };
        expect(await clearOldSignInData(failing, log)).toBe(false);
        expect(await clearOldSignInData(undefined, log)).toBe(false);
        expect(log).toHaveBeenCalledTimes(2);
    });
});
