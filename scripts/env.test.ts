import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loadExtensionEnv } from "./env.ts";

const dir: string = mkdtempSync(join(tmpdir(), "raiden-env-"));
function file(name: string, body: string): string {
    const path = join(dir, name);
    writeFileSync(path, body);
    return path;
}

test("a missing extension env file fails and names the file and the example", () => {
    assert.throws(
        () => loadExtensionEnv(join(dir, ".env.extension.local"), {}),
        /^Error: \.env\.extension\.local is missing\. Copy \.env\.extension\.example to \.env\.extension\.local/,
    );
    assert.throws(() => loadExtensionEnv(join(dir, ".env.extension.prod"), {}), /\.env\.extension\.prod is missing/);
});

test("an empty or absent key fails even when the file exists", () => {
    assert.throws(() => loadExtensionEnv(file("a", "RAIDEN_EXTENSION_KEY=''\n"), {}), /RAIDEN_EXTENSION_KEY is empty/);
    assert.throws(() => loadExtensionEnv(file("b", "OTHER=1\n"), {}), /RAIDEN_EXTENSION_KEY is empty/);
});

test("the file key is loaded, and an exported key wins over it", () => {
    const path = file("c", "RAIDEN_EXTENSION_KEY='FILEKEY'\n");
    const fromFile: NodeJS.ProcessEnv = {};
    loadExtensionEnv(path, fromFile);
    assert.equal(fromFile.RAIDEN_EXTENSION_KEY, "FILEKEY");
    const exported: NodeJS.ProcessEnv = { RAIDEN_EXTENSION_KEY: "EXPORTED" };
    loadExtensionEnv(path, exported);
    assert.equal(exported.RAIDEN_EXTENSION_KEY, "EXPORTED");
});

test("an exported key does not replace the file requirement", () => {
    assert.throws(() => loadExtensionEnv(join(dir, "none"), { RAIDEN_EXTENSION_KEY: "EXPORTED" }), /is missing/);
});
