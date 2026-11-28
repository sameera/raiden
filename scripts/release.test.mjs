import assert from "node:assert/strict";
import { test } from "node:test";
import { parseVersion, replaceVersion, runRelease, selectVersion } from "./release.mjs";

test("selects the next patch from the highest release tag", () => {
    assert.equal(selectVersion(["v0.0.9", "v0.1.0", "notes", "v0.0.12"]), "v0.1.1");
    assert.equal(selectVersion([]), "v0.0.1");
    assert.equal(selectVersion(["v0.1.0"], "0.2.0"), "v0.2.0");
    assert.throws(() => selectVersion(["v0.1.0"], "0.0.99"));
    assert.throws(() => parseVersion("0.0.001"));
    assert.throws(() => parseVersion("0.0.65536"));
    assert.equal(replaceVersion('{"manifest_version":3,"version":"0.0.0"}', "0.0.1"),
        '{"manifest_version":3,"version":"0.0.1"}');
});

function fakeRelease(failAt, resume = false) {
    const calls = [];
    const files = new Map([
        ["package.json", `{"version":"${resume ? "0.0.1" : "0.0.0"}"}\n`],
        ["apps/extension/manifest.json", `{"manifest_version":3,"version":"${resume ? "0.0.1" : "0.0.0"}"}\n`],
    ]);
    const run = (cmd, args) => {
        const call = `${cmd} ${args.join(" ")}`;
        calls.push(call);
        if (call === failAt) throw new Error("simulated failure");
        if (call === "git branch --show-current") return "main";
        if (call === "git rev-parse HEAD") return resume ? "release" : "abc";
        if (call === "git rev-parse origin/main" || call === "git rev-parse HEAD^") return resume ? "base" : "abc";
        if (call === "git log -1 --format=%s") return resume ? "Release v0.0.1" : "Merge pull request #130";
        if (call === "git tag --list v*") return "";
        if (call === "pnpm build" || call === "node infra/src/commands/build-extension.ts") {
            files.set("dist/apps/extension/manifest.json", '{"version":"0.0.1"}');
        }
        return "";
    };
    return { calls, io: { run, read: (path) => files.get(path), write: (path, value) => files.set(path, value), log: () => {} } };
}

test("checks, deploys backend then web, builds the deployed extension, and tags last", () => {
    const { calls, io } = fakeRelease();
    assert.equal(runRelease([], io), "v0.0.1");
    const steps = ["pnpm typecheck", "pnpm test", "pnpm build", "pnpm aws:update-backend",
        "pnpm aws:update-web", "node infra/src/commands/build-extension.ts", "git tag -a v0.0.1 -m Release v0.0.1",
        "git push origin main", "git push origin v0.0.1"];
    assert.deepEqual(calls.filter((call) => steps.includes(call)), steps);
});

test("a failed build prevents deployment and tagging", () => {
    const { calls, io } = fakeRelease("pnpm build");
    assert.throws(() => runRelease([], io), /simulated failure/);
    assert.equal(calls.some((call) => call.includes("aws:update")), false);
    assert.equal(calls.some((call) => call.startsWith("git tag -a")), false);
});

test("a failed web deployment prevents tagging", () => {
    const { calls, io } = fakeRelease("pnpm aws:update-web");
    assert.throws(() => runRelease([], io), /simulated failure/);
    assert.ok(calls.includes("pnpm aws:update-backend"));
    assert.equal(calls.some((call) => call.startsWith("git tag -a")), false);
});

test("retries an untagged release commit without making another commit", () => {
    const { calls, io } = fakeRelease(undefined, true);
    assert.equal(runRelease([], io), "v0.0.1");
    assert.equal(calls.some((call) => call.startsWith("git commit ")), false);
    assert.ok(calls.includes("git tag -a v0.0.1 -m Release v0.0.1"));
});
