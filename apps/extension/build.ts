// Run from the repo root: node apps/extension/build.ts
import { build } from "esbuild";
import { execSync } from "node:child_process";
import { FRONTEND_PROD_ENV_PATH, loadFrontendEnv } from "../../scripts/env.ts";
import { teamManifest } from "./src/team.ts";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";

if (process.argv.length > 3 || (process.argv[2] && process.argv[2] !== "--prod")) {
    throw new Error("Usage: node apps/extension/build.ts [--prod]");
}
const prod: boolean = process.argv[2] === "--prod";
if (!loadFrontendEnv(FRONTEND_PROD_ENV_PATH) && prod) {
    throw new Error(".env.frontend.prod is required for the production extension build.");
}

const out: string = `dist/apps/extension/${prod ? "prod" : "local"}`;

// Team build settings (D10): fixed in the bundle when each team builds the extension.
const team = {
    clientId: process.env.RAIDEN_GITHUB_CLIENT_ID ?? "",
    backendUrl: process.env.RAIDEN_BACKEND_URL ?? "",
};
const extensionKey: string = process.env.RAIDEN_EXTENSION_KEY ?? "";
const define = { __RAIDEN_TEAM__: JSON.stringify(team) };

function git(args: string): string {
    return execSync(`git ${args}`, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
}

// The manifest version is the release version. Before the first release, 0.0.0 is a placeholder;
// use the commit count so development builds have a valid Chrome version. `version_name` adds
// the commit, latest merged PR, and dirty flag for chrome://extensions.
async function stampedManifest(): Promise<Record<string, unknown>> {
    const manifest = teamManifest(JSON.parse(await readFile("apps/extension/manifest.json", "utf8")), {
        backendUrl: team.backendUrl,
        extensionKey,
    });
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

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
// The content script runs on every github.com page. It stays small and loads the app on demand.
await build({
    entryPoints: ["apps/extension/src/content.ts"],
    bundle: true,
    format: "iife",
    target: "chrome120",
    tsconfig: "apps/extension/tsconfig.json",
    outfile: `${out}/content.js`,
});
// The background worker owns the sign-in record and runs in its own context.
await build({
    entryPoints: ["apps/extension/src/background.ts"],
    bundle: true,
    format: "iife",
    target: "chrome120",
    tsconfig: "apps/extension/tsconfig.json",
    define,
    outfile: `${out}/background.js`,
});
// The app bundle is a web-accessible module. Preact's React compatibility layer is on.
await build({
    entryPoints: ["apps/extension/src/app.ts"],
    bundle: true,
    format: "esm",
    target: "chrome120",
    tsconfig: "apps/extension/tsconfig.json",
    jsx: "automatic",
    jsxImportSource: "preact",
    alias: { react: "preact/compat", "react-dom": "preact/compat" },
    loader: { ".css": "text" },
    minify: true,
    outfile: `${out}/app.js`,
});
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
    minify: true,
    outfile: `${out}/settings.js`,
});
await cp("apps/extension/src/settings.html", `${out}/settings.html`);
await writeFile(`${out}/manifest.json`, JSON.stringify(await stampedManifest(), null, 4) + "\n");
await cp("libs/design-system/fonts", `${out}/fonts`, { recursive: true });
await cp("docs/assets/raiden-128x.png", `${out}/raiden-128x.png`);
await cp("docs/assets/raiden-16x.svg", `${out}/raiden-16x.svg`);
