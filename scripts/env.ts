// Loads the repo-root frontend env file into a build's environment, so a build never runs with
// empty team settings because a shell forgot to source the file. Values already in the
// environment win: `process.loadEnvFile` does not overwrite them, so a CI job or a one-off
// `RAIDEN_GITHUB_CLIENT_ID=... node apps/web/build.ts` still takes precedence.
import { existsSync, readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { parseEnv } from "node:util";

// The build scripts already run from the repo root (see the header of each build.ts), so the file
// is found the same way their other paths are.
export const FRONTEND_ENV_PATH: string = join(process.cwd(), ".env.frontend.local");
export const FRONTEND_PROD_ENV_PATH: string = join(process.cwd(), ".env.frontend.prod");
// The extension build reads only its key, from its own file (#171 D1). Both files are required.
export const EXTENSION_ENV_PATH: string = join(process.cwd(), ".env.extension.local");
export const EXTENSION_PROD_ENV_PATH: string = join(process.cwd(), ".env.extension.prod");

// Deploy commands select the production file for their child build. Ordinary builds use the
// local file. A missing file is not an error here: the build uses its existing environment.
// The extension build is stricter: see `loadExtensionEnv`.
export function loadFrontendEnv(
    path: string = resolve(process.cwd(), process.env.RAIDEN_FRONTEND_ENV_FILE ?? ".env.frontend.local"),
): boolean {
    if (!existsSync(path)) {
        return false;
    }
    process.loadEnvFile(path);
    return true;
}

// Loads an extension build's env file and checks its key. Both builds need the file and a key,
// because a manifest without `key` gives the extension a folder-based ID. An exported
// RAIDEN_EXTENSION_KEY still wins over the file value, but the file must exist.
export function loadExtensionEnv(path: string, env: NodeJS.ProcessEnv = process.env): void {
    const name: string = basename(path);
    if (!existsSync(path)) {
        throw new Error(`${name} is missing. Copy .env.extension.example to ${name} and set RAIDEN_EXTENSION_KEY.`);
    }
    // `process.loadEnvFile` writes to process.env and keeps values already set there.
    if (env === process.env) {
        process.loadEnvFile(path);
    } else {
        const fromFile: NodeJS.ProcessEnv = parseEnv(readFileSync(path, "utf8"));
        for (const [key, value] of Object.entries(fromFile)) {
            if (env[key] === undefined) env[key] = value;
        }
    }
    if (!env.RAIDEN_EXTENSION_KEY) {
        throw new Error(`RAIDEN_EXTENSION_KEY is empty. Set it in ${name} (copy .env.extension.example) or export it.`);
    }
}
