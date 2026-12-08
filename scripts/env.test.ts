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

test("RAIDEN_WEB_VIEWS is optional and gives no built-in addresses when absent or empty", () => {
    assert.deepEqual(loadExtensionEnv(file("d", "RAIDEN_EXTENSION_KEY=K\n"), {}), {});
    assert.deepEqual(loadExtensionEnv(file("e", "RAIDEN_EXTENSION_KEY=K\nRAIDEN_WEB_VIEWS=''\n"), {}), {});
});

test("RAIDEN_WEB_VIEWS is parsed, and an exported value wins over the file", () => {
    const path = file("f", "RAIDEN_EXTENSION_KEY=K\nRAIDEN_WEB_VIEWS='acme=https://a.example'\n");
    assert.deepEqual(loadExtensionEnv(path, {}), { acme: { owner: "acme", address: "https://a.example/" } });
    const exported = loadExtensionEnv(path, { RAIDEN_WEB_VIEWS: "beta=https://b.example" });
    assert.deepEqual(Object.keys(exported), ["beta"]);
});

test("a malformed RAIDEN_WEB_VIEWS fails and names the bad item", () => {
    const path = file("g", "RAIDEN_EXTENSION_KEY=K\nRAIDEN_WEB_VIEWS='acme'\n");
    assert.throws(() => loadExtensionEnv(path, {}), /RAIDEN_WEB_VIEWS is not valid.*"acme" must be owner=address/);
});
