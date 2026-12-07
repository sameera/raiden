import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { keyedManifest } from "./manifest-key.ts";

const base: Record<string, unknown> = JSON.parse(readFileSync(new URL("../manifest.json", import.meta.url), "utf8"));

describe("extension manifest", () => {
    it("has no host permission and no identity permission, and keeps storage (G5)", () => {
        expect(base.permissions).toEqual(["storage"]);
        expect(base.host_permissions).toBeUndefined();
        expect(base.background).toEqual({ service_worker: "background.js" });
    });
    it("keeps the same small content script on github.com only (G25)", () => {
        expect(base.content_scripts).toEqual([{ matches: ["https://github.com/*"], js: ["content.js"], run_at: "document_idle" }]);
    });
    it("carries the extension key when one is set, so two builds share an ID (G3, G6)", () => {
        expect(keyedManifest(base, "KEY").key).toBe("KEY");
        expect(keyedManifest(base, "KEY")).toEqual(keyedManifest({ ...base }, "KEY"));
    });
    it("adds nothing but the key, and refuses to build without a key (G1, G5)", () => {
        expect(() => keyedManifest(base, "")).toThrow("RAIDEN_EXTENSION_KEY is empty");
        expect(keyedManifest(base, "KEY")).toEqual({ ...base, key: "KEY" });
    });
});
