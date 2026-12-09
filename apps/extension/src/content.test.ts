import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The code only: comments may name what the script does not do.
const source = (name: string): string =>
    readFileSync(new URL(name, import.meta.url), "utf8")
        .split("\n")
        .filter((line: string) => !line.trim().startsWith("//"))
        .join("\n");

describe("content script", () => {
    it("uses no extension storage, so the saved addresses stay closed to it (G11, G12)", () => {
        const content: string = source("./content.ts") + source("./frame-runtime.ts");
        expect(content).not.toMatch(/storage/i);
        expect(content).not.toMatch(/SAVED_ADDRESSES|webViewAddresses|addresses\.ts/);
    });
    it("writes nothing to github.com's storage and never touches the extension's storage (253:G20)", () => {
        const content: string = source("./content.ts") + source("./frame-runtime.ts");
        expect(content).not.toMatch(/indexedDB|localStorage|sessionStorage|chrome\.storage|browser\.storage|document\.cookie/);
    });
    it("no longer loads the app on demand (G19, D7)", () => {
        const content: string = source("./content.ts");
        expect(content).not.toMatch(/app\.js|mountRaiden|import\(/);
    });
});
