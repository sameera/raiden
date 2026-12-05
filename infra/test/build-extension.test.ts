import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { requireExtensionKey } from "../src/commands/build-extension.ts";

describe("extension build command", () => {
    it("passes with only the extension key set (G8)", () => {
        expect(() => requireExtensionKey({ RAIDEN_EXTENSION_KEY: "KEY" })).not.toThrow();
    });

    it("fails with a clear message when the key is missing (G9)", () => {
        expect(() => requireExtensionKey({})).toThrow("RAIDEN_EXTENSION_KEY is required");
        expect(() => requireExtensionKey({ RAIDEN_EXTENSION_KEY: "" })).toThrow("RAIDEN_EXTENSION_KEY is required");
    });

    it("reads no stack output, no secret and no team value (G8)", () => {
        const source: string = readFileSync("infra/src/commands/build-extension.ts", "utf8");
        expect(source).not.toMatch(/aws\.ts|stackOutputs|readSecret|readClientId|RAIDEN_BACKEND_URL|RAIDEN_GITHUB_CLIENT_ID/);
    });
});
