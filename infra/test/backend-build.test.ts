// Story #97: the backend build is repeatable, so an unchanged checkout uploads no new code (D8, G2).
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const dirs: string[] = [];

function tempDir(prefix: string): string {
    const dir: string = mkdtempSync(join(tmpdir(), prefix));
    dirs.push(dir);
    return dir;
}

// Each build is about 30 MB, and /tmp is often a small tmpfs.
afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function buildInto(dir: string): string {
    execFileSync("scripts/emulator.sh", ["build"], {
        env: { ...process.env, RAIDEN_LAMBDA_DIR: dir, PATH: `${process.env.PATH}:/usr/local/go/bin` },
        stdio: "pipe",
    });
    return createHash("sha256").update(readFileSync(join(dir, "lambda.zip"))).digest("hex");
}

describe("backend build", () => {
    it("gives the same zip from the same source", () => {
        const a: string = buildInto(tempDir("raiden-build-a-"));
        const b: string = buildInto(tempDir("raiden-build-b-"));
        expect(a).toBe(b);
    });
});
