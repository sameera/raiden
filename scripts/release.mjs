import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const VERSION_FILES = ["package.json", "apps/extension/manifest.json"];

export function parseVersion(value) {
    const match = VERSION.exec(value);
    if (!match || match.slice(1).some((part) => Number(part) > 65535)) {
        throw new Error(`Invalid release version: ${value}. Use major.minor.patch, with each number from 0 to 65535.`);
    }
    return match.slice(1).map(Number);
}

export function compareVersions(a, b) {
    for (let i = 0; i < 3; i++) {
        if (a[i] !== b[i]) return a[i] - b[i];
    }
    return 0;
}

export function selectVersion(tags, explicit) {
    const previous = tags.filter((tag) => /^v\d+\.\d+\.\d+$/.test(tag))
        .map((tag) => ({ tag, parts: parseVersion(tag.slice(1)) }))
        .sort((a, b) => compareVersions(b.parts, a.parts))[0];
    const next = explicit ? parseVersion(explicit) : previous ? [...previous.parts] : [0, 0, 0];
    if (!explicit) next[2]++;
    if (next[2] > 65535 || compareVersions(next, [0, 0, 0]) === 0 ||
        (previous && compareVersions(next, previous.parts) <= 0)) {
        throw new Error(`Release version must be greater than ${previous?.tag ?? "v0.0.0"} and valid for Chrome.`);
    }
    return `v${next.join(".")}`;
}

export function replaceVersion(source, version) {
    if (!/"version"\s*:\s*"[^"]+"/.test(source)) throw new Error("Version field is missing.");
    return source.replace(/("version"\s*:\s*")[^"]+("\s*)/, (_, before, after) => `${before}${version}${after}`);
}

function systemRun(command, args, capture = false) {
    const output = execFileSync(command, args, { encoding: "utf8", stdio: capture ? ["ignore", "pipe", "inherit"] : "inherit" });
    return capture ? output.trim() : "";
}

function parseArgs(args) {
    if (args.length === 0) return undefined;
    if (args.length === 2 && args[0] === "--version") return args[1];
    throw new Error("Usage: pnpm release [--version major.minor.patch]");
}

export function runRelease(args, io = {}) {
    const run = io.run ?? systemRun;
    const read = io.read ?? ((path) => readFileSync(path, "utf8"));
    const write = io.write ?? ((path, content) => writeFileSync(path, content));
    const log = io.log ?? console.log;
    const explicit = parseArgs(args);

    if (run("git", ["status", "--porcelain"], true) !== "") throw new Error("Start from a clean checkout.");
    if (run("git", ["branch", "--show-current"], true) !== "main") throw new Error("Run releases from main.");
    run("git", ["fetch", "origin", "main", "--tags"]);
    const head = run("git", ["rev-parse", "HEAD"], true);
    const remoteHead = run("git", ["rev-parse", "origin/main"], true);
    const tags = run("git", ["tag", "--list", "v*"], true).split("\n").filter(Boolean);
    const tag = selectVersion(tags, explicit);
    if (tags.includes(tag)) throw new Error(`Tag ${tag} already exists.`);
    const version = tag.slice(1);
    const sources = VERSION_FILES.map((path) => ({ path, source: read(path) }));
    const current = sources.map(({ source }) => JSON.parse(source).version);
    if (new Set(current).size !== 1) throw new Error("Version fields do not agree.");
    const releaseCommit = run("git", ["log", "-1", "--format=%s"], true) === `Release ${tag}`;
    const resume = releaseCommit && current[0] === version &&
        (head === remoteHead || run("git", ["rev-parse", "HEAD^"], true) === remoteHead);
    if (!resume && head !== remoteHead) {
        throw new Error("Local main must match origin/main before releasing.");
    }
    run("node", ["infra/src/commands/build-extension.ts", "--check"]);
    if (!resume) {
        for (const { path, source } of sources) write(path, replaceVersion(source, version));
        run("git", ["add", "--", ...VERSION_FILES]);
        run("git", ["commit", "-m", `Release ${tag}`]);
    }

    log(`Checking ${tag}...`);
    run("pnpm", ["typecheck"]);
    run("pnpm", ["test"]);
    run("pnpm", ["build"]);
    if (JSON.parse(read("dist/apps/extension/manifest.json")).version !== version) {
        throw new Error("Built extension version differs from the release version.");
    }

    log(`Deploying ${tag}...`);
    run("pnpm", ["aws:update-backend"]);
    run("pnpm", ["aws:update-web"]);
    run("node", ["infra/src/commands/build-extension.ts"]);
    if (JSON.parse(read("dist/apps/extension/manifest.json")).version !== version) {
        throw new Error("Deployment extension version differs from the release version.");
    }
    run("git", ["tag", "-a", tag, "-m", `Release ${tag}`]);
    run("git", ["push", "origin", "main"]);
    run("git", ["push", "origin", tag]);
    log(`Released ${tag}. Extension: dist/apps/extension`);
    return tag;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
    try {
        runRelease(process.argv.slice(2));
    } catch (err) {
        console.error(err instanceof Error ? err.message : String(err));
        process.exitCode = 1;
    }
}
