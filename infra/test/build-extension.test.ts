import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("extension build command", () => {
    it("reads the prod env file through the shared extension check (G8, G9)", () => {
        const source: string = readFileSync("infra/src/commands/build-extension.ts", "utf8");
        expect(source).toContain("loadExtensionEnv(EXTENSION_PROD_ENV_PATH)");
    });

    it("reads no stack output, no secret and no team value (G8)", () => {
        const source: string = readFileSync("infra/src/commands/build-extension.ts", "utf8");
        expect(source).not.toMatch(/aws\.ts|stackOutputs|readSecret|readClientId|RAIDEN_BACKEND_URL|RAIDEN_GITHUB_CLIENT_ID/);
    });
});
