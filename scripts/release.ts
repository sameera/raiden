import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const VERSION_FILES = ["package.json", "apps/extension/manifest.json"];
type Version = [number, number, number];
type ReleaseIO = {
    run?: (command: string, args: string[], capture?: boolean) => string;
    read?: (path: string) => string;
    write?: (path: string, content: string) => void;
    log?: (message: string) => void;
};

export function parseVersion(value: string): Version {
    const match = VERSION.exec(value);
    if (!match || match.slice(1).some((part) => Number(part) > 65535)) {
        throw new Error(`Invalid release version: ${value}. Use major.minor.patch, with each number from 0 to 65535.`);
    }
    return match.slice(1).map(Number) as Version;
}

export function compareVersions(a: Version, b: Version) {
    for (let i = 0; i < 3; i++) {
        if (a[i] !== b[i]) return a[i] - b[i];
    }
    return 0;
}

export function selectVersion(tags: string[], explicit?: string) {
    const previous = tags.filter((tag) => /^v\d+\.\d+\.\d+$/.test(tag))
        .map((tag) => ({ tag, parts: parseVersion(tag.slice(1)) }))
        .sort((a, b) => compareVersions(b.parts, a.parts))[0];
    const next: Version = explicit ? parseVersion(explicit) : previous ? [...previous.parts] : [0, 0, 0];
    if (!explicit) next[2]++;
    if (next[2] > 65535 || compareVersions(next, [0, 0, 0]) === 0 ||
        (previous && compareVersions(next, previous.parts) <= 0)) {
        throw new Error(`Release version must be greater than ${previous?.tag ?? "v0.0.0"} and valid for Chrome.`);
    }
    return `v${next.join(".")}`;
}

export function replaceVersion(source: string, version: string) {
    if (!/"version"\s*:\s*"[^"]+"/.test(source)) throw new Error("Version field is missing.");
    return source.replace(/("version"\s*:\s*")[^"]+("\s*)/, (_, before, after) => `${before}${version}${after}`);
}

function systemRun(command: string, args: string[], capture = false) {
    const output = execFileSync(command, args, { encoding: "utf8", stdio: capture ? ["ignore", "pipe", "inherit"] : "inherit" });
    return capture ? output.trim() : "";
}

function parseArgs(args: string[]) {
    if (args.length === 0) return undefined;
    if (args.length === 2 && args[0] === "--version") return args[1];
    throw new Error("Usage: pnpm release [--version major.minor.patch]");
}

export function runRelease(args: string[], io: ReleaseIO = {}) {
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
    const sources = VERSION_FILES.map((path) => ({ path, source: read(path) }));
    const current = sources.map(({ source }) => JSON.parse(source).version);
    if (explicit === undefined && new Set(current).size !== 1) throw new Error("Version fields do not agree. Pass --version to set both fields explicitly.");
    const subject = run("git", ["log", "-1", "--format=%s"], true);
    const releaseTag = /^Release (v\d+\.\d+\.\d+)$/.exec(subject)?.[1];
    const published = !!releaseTag && tags.includes(releaseTag) &&
        run("git", ["ls-remote", "--tags", "origin", `refs/tags/${releaseTag}`], true) !== "";
    const resume = !!releaseTag && !published && current.every((version) => version === releaseTag.slice(1)) &&
        (head === remoteHead || run("git", ["rev-parse", "HEAD^"], true) === remoteHead);
    const currentTag = new Set(current).size === 1 ? `v${current[0]}` : undefined;
    const pendingTag = currentTag && tags.includes(currentTag) &&
        run("git", ["rev-list", "-n", "1", currentTag], true) === head &&
        run("git", ["ls-remote", "--tags", "origin", `refs/tags/${currentTag}`], true) === ""
        ? currentTag : undefined;
    const tag = resume && releaseTag ? releaseTag : pendingTag ?? selectVersion(tags, explicit);
    if (explicit && resume && tag !== `v${explicit}`) throw new Error(`Release commit is ${tag}, not v${explicit}.`);
    if (explicit && pendingTag && tag !== `v${explicit}`) throw new Error(`Pending release is ${tag}, not v${explicit}.`);
    const tagExists = tags.includes(tag);
    if (tagExists && (!resume && !pendingTag || run("git", ["rev-list", "-n", "1", tag], true) !== head)) {
        throw new Error(`Tag ${tag} already exists on another commit.`);
    }
    const version = tag.slice(1);
    if (!resume && head !== remoteHead) {
        throw new Error("Local main must match origin/main before releasing.");
    }
    run("node", ["infra/src/commands/build-extension.ts", "--check"]);
    if (!resume) {
        const changed = sources.map(({ path, source }) => ({ path, source, updated: replaceVersion(source, version) }))
            .filter(({ source, updated }) => source !== updated);
        if (changed.length > 0) {
            for (const { path, updated } of changed) write(path, updated);
            run("git", ["add", "--", ...VERSION_FILES]);
            run("git", ["commit", "-m", `Release ${tag}`]);
        }
    }

    log(`Checking ${tag}...`);
    run("pnpm", ["typecheck"]);
    run("pnpm", ["test"]);
    // The release ships only the prod extension, so the local extension build is skipped. The prod
    // build runs before deploying, so a failed extension build leaves nothing live.
    run("pnpm", ["exec", "nx", "run-many", "-t", "build", "--exclude=extension"]);
    run("node", ["infra/src/commands/build-extension.ts"]);
    if (JSON.parse(read("dist/apps/extension/prod/manifest.json")).version !== version) {
        throw new Error("Built extension version differs from the release version.");
    }

    log(`Deploying ${tag}...`);
    run("pnpm", ["aws:update-backend"]);
    run("pnpm", ["aws:update-web"]);
    run("git", ["push", "origin", "main"]);
    if (!tagExists) run("git", ["tag", "-a", tag, "-m", `Release ${tag}`]);
    run("git", ["push", "origin", tag]);
    log(`Released ${tag}. Extension: dist/apps/extension/prod`);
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
