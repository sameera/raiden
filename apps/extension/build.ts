// Run from the repo root: node apps/extension/build.ts
import { build } from "esbuild";
import { execSync } from "node:child_process";
import { EXTENSION_ENV_PATH, EXTENSION_PROD_ENV_PATH, loadExtensionEnv } from "../../scripts/env.ts";
import { keyedManifest } from "./src/manifest-key.ts";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";

if (process.argv.length > 3 || (process.argv[2] && process.argv[2] !== "--prod")) {
    throw new Error("Usage: node apps/extension/build.ts [--prod]");
}
const prod: boolean = process.argv[2] === "--prod";
// The env file is required (.env.extension.local, or .env.extension.prod with --prod) and must
// give a key. An exported RAIDEN_EXTENSION_KEY takes precedence over the file value. The optional
// RAIDEN_WEB_VIEWS is checked there too, and its addresses are built into the frame and settings pages.
const builtInAddresses = loadExtensionEnv(prod ? EXTENSION_PROD_ENV_PATH : EXTENSION_ENV_PATH);

const out: string = `dist/apps/extension/${prod ? "prod" : "local"}`;

// The build inputs are the extension key, which fixes the extension ID, and the optional built-in
// web view addresses. The addresses are the only team value built into any file, and only into the
// frame and settings pages. A build that has them is specific to those teams (#171 D1 relaxed).
const extensionKey: string = process.env.RAIDEN_EXTENSION_KEY as string;

function git(args: string): string {
    return execSync(`git ${args}`, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
}

// The manifest version is the release version. Before the first release, 0.0.0 is a placeholder;
// use the commit count so development builds have a valid Chrome version. `version_name` adds
// the commit, latest merged PR, and dirty flag for chrome://extensions.
async function stampedManifest(): Promise<Record<string, unknown>> {
    const manifest = keyedManifest(JSON.parse(await readFile("apps/extension/manifest.json", "utf8")), extensionKey);
    let sha: string;
    let dirty: boolean;
    let subjects: string;
    try {
        sha = git("rev-parse --short HEAD");
        dirty = git("status --porcelain") !== "";
        subjects = git("log --first-parent --format=%s -n 200");
    } catch {
        return manifest;
    }
    const version = String(manifest.version);
    const chromeVersion = version === "0.0.0" ? `0.0.${git("rev-list --count --first-parent HEAD")}` : version;
    // Merge commits read "Merge pull request #N"; squash merges end with "(#N)".
    const pr = /Merge pull request #(\d+)|\(#(\d+)\)$/m.exec(subjects);
    const prNumber = pr?.[1] ?? pr?.[2];
    const details = [`${sha}${dirty ? "-dirty" : ""}`, prNumber ? `PR #${prNumber}` : null].filter(Boolean);
    return { ...manifest, version: chromeVersion, version_name: `${chromeVersion} (${details.join(", ")})` };
}

const builtInDefine: Record<string, string> = {
    __RAIDEN_BUILT_IN_ADDRESSES__: JSON.stringify(builtInAddresses),
};

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
// The content script runs on every github.com page. It stays small.
await build({
    entryPoints: ["apps/extension/src/content.ts"],
    bundle: true,
    format: "iife",
    target: "chrome120",
    tsconfig: "apps/extension/tsconfig.json",
    outfile: `${out}/content.js`,
});
// The background worker closes extension storage to content scripts. It holds no sign-in.
await build({
    entryPoints: ["apps/extension/src/background.ts"],
    bundle: true,
    format: "iife",
    target: "chrome120",
    tsconfig: "apps/extension/tsconfig.json",
    outfile: `${out}/background.js`,
});
// The frame page is a web-accessible extension page: the Raiden tab frames it and it frames the
// owner's web view.
await build({
    entryPoints: ["apps/extension/src/frame.tsx"],
    bundle: true,
    format: "esm",
    target: "chrome120",
    tsconfig: "apps/extension/tsconfig.json",
    jsx: "automatic",
    jsxImportSource: "preact",
    alias: { react: "preact/compat", "react-dom": "preact/compat" },
    loader: { ".css": "text" },
    define: builtInDefine,
    minify: true,
    outfile: `${out}/frame.js`,
});
await cp("apps/extension/src/frame.html", `${out}/frame.html`);
// The settings page is an extension page: it lists, saves and removes the saved addresses.
await build({
    entryPoints: ["apps/extension/src/settings.tsx"],
    bundle: true,
    format: "esm",
    target: "chrome120",
    tsconfig: "apps/extension/tsconfig.json",
    jsx: "automatic",
    jsxImportSource: "preact",
    alias: { react: "preact/compat", "react-dom": "preact/compat" },
    loader: { ".css": "text" },
    define: builtInDefine,
    minify: true,
    outfile: `${out}/settings.js`,
});
await cp("apps/extension/src/settings.html", `${out}/settings.html`);
await writeFile(`${out}/manifest.json`, JSON.stringify(await stampedManifest(), null, 4) + "\n");
await cp("docs/assets/raiden-128x.png", `${out}/raiden-128x.png`);
await cp("docs/assets/raiden-16x.svg", `${out}/raiden-16x.svg`);
