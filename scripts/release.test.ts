import assert from "node:assert/strict";
import { test } from "node:test";
import { parseVersion, replaceVersion, runRelease, selectVersion } from "./release.ts";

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

function fakeRelease(failAt?: string, resume = false, tagged = false, tagTarget = "release", published = false) {
    const calls: string[] = [];
    const files = new Map([
        ["package.json", `{"version":"${resume ? "0.0.1" : "0.0.0"}"}\n`],
        ["apps/extension/manifest.json", `{"manifest_version":3,"version":"${resume ? "0.0.1" : "0.0.0"}"}\n`],
    ]);
    const run = (cmd: string, args: string[]) => {
        const call = `${cmd} ${args.join(" ")}`;
        calls.push(call);
        if (call === failAt) throw new Error("simulated failure");
        if (call === "git branch --show-current") return "main";
        if (call === "git rev-parse HEAD") return resume ? "release" : "abc";
        if (call === "git rev-parse origin/main") return published ? "release" : resume ? "base" : "abc";
        if (call === "git rev-parse HEAD^") return resume ? "base" : "abc";
        if (call === "git log -1 --format=%s") return resume ? "Release v0.0.1" : "Merge pull request #130";
        if (call === "git tag --list v*") return tagged ? "v0.0.1" : "";
        if (call === "git ls-remote --tags origin refs/tags/v0.0.1") return published ? "tag-object\trefs/tags/v0.0.1" : "";
        if (call === "git rev-list -n 1 v0.0.1") return tagTarget;
        if (call === "node infra/src/commands/build-extension.ts") {
            files.set("dist/apps/extension/prod/manifest.json", JSON.stringify({ version: JSON.parse(files.get("package.json")!).version }));
        }
        return "";
    };
    return { calls, io: { run, read: (path: string) => files.get(path)!, write: (path: string, value: string) => files.set(path, value), log: () => {} } };
}

test("checks, deploys, pushes the commit, then tags", () => {
    const { calls, io } = fakeRelease();
    assert.equal(runRelease([], io), "v0.0.1");
    const steps = ["pnpm typecheck", "pnpm test", "pnpm exec nx run-many -t build --exclude=extension",
        "node infra/src/commands/build-extension.ts", "pnpm aws:update-backend", "pnpm aws:update-web", "git push origin main",
        "git tag -a v0.0.1 -m Release v0.0.1", "git push origin v0.0.1"];
    assert.deepEqual(calls.filter((call) => steps.includes(call)), steps);
});

test("an explicit version replaces mismatched package and extension versions", () => {
    const { calls, io } = fakeRelease();
    io.write("apps/extension/manifest.json", '{"manifest_version":3,"version":"0.5.0"}\n');

    assert.equal(runRelease(["--version", "1.0.0"], io), "v1.0.0");
    assert.equal(JSON.parse(io.read("package.json")).version, "1.0.0");
    assert.equal(JSON.parse(io.read("apps/extension/manifest.json")).version, "1.0.0");
    assert.ok(calls.includes("git commit -m Release v1.0.0"));
});

test("releases the current commit when both version files already match the next tag", () => {
    const { calls, io } = fakeRelease();
    io.write("package.json", '{"version":"0.0.1"}\n');
    io.write("apps/extension/manifest.json", '{"manifest_version":3,"version":"0.0.1"}\n');

    assert.equal(runRelease([], io), "v0.0.1");
    assert.equal(calls.some((call) => call.startsWith("git add ") || call.startsWith("git commit ")), false);
    assert.ok(calls.includes("git tag -a v0.0.1 -m Release v0.0.1"));
});

test("retries an unpublished tag on a current commit without bumping the version", () => {
    const { calls, io } = fakeRelease(undefined, false, true, "abc");
    io.write("package.json", '{"version":"0.0.1"}\n');
    io.write("apps/extension/manifest.json", '{"manifest_version":3,"version":"0.0.1"}\n');

    assert.equal(runRelease([], io), "v0.0.1");
    assert.equal(calls.some((call) => call.startsWith("git commit ") || call.startsWith("git tag -a ")), false);
    assert.ok(calls.includes("git push origin v0.0.1"));
});

test("a failed build prevents deployment and tagging", () => {
    const { calls, io } = fakeRelease("pnpm exec nx run-many -t build --exclude=extension");
    assert.throws(() => runRelease([], io), /simulated failure/);
    assert.equal(calls.some((call) => call.includes("aws:update")), false);
    assert.equal(calls.some((call) => call.startsWith("git tag -a")), false);
});

test("a failed extension build prevents deployment and tagging", () => {
    const { calls, io } = fakeRelease("node infra/src/commands/build-extension.ts");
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

test("a failed commit push leaves no tag, and retry uses the release commit", () => {
    const failed = fakeRelease("git push origin main");
    assert.throws(() => runRelease([], failed.io), /simulated failure/);
    assert.equal(failed.calls.some((call) => call.startsWith("git tag -a")), false);

    const retry = fakeRelease(undefined, true);
    assert.equal(runRelease([], retry.io), "v0.0.1");
    assert.equal(retry.calls.some((call) => call.startsWith("git commit ")), false);
});

test("a failed tag push resumes the same release and reuses its local tag", () => {
    const { calls, io } = fakeRelease(undefined, true, true);
    assert.equal(runRelease([], io), "v0.0.1");
    assert.equal(calls.some((call) => call.startsWith("git commit ")), false);
    assert.equal(calls.some((call) => call.startsWith("git tag -a")), false);
    assert.ok(calls.includes("git push origin v0.0.1"));
});

test("rejects a local release tag on another commit", () => {
    const { calls, io } = fakeRelease(undefined, true, true, "other");
    assert.throws(() => runRelease([], io), /already exists on another commit/);
    assert.equal(calls.some((call) => call.startsWith("pnpm ")), false);
});

test("a published release starts the next patch", () => {
    const { calls, io } = fakeRelease(undefined, true, true, "release", true);
    assert.equal(runRelease([], io), "v0.0.2");
    assert.ok(calls.includes("git commit -m Release v0.0.2"));
});
