// Loads the repo-root frontend env file into a build's environment, so a build never runs with
// empty team settings because a shell forgot to source the file. Values already in the
// environment win: `process.loadEnvFile` does not overwrite them, so a CI job or a one-off
// `RAIDEN_GITHUB_CLIENT_ID=... node apps/web/build.ts` still takes precedence.
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

// The build scripts already run from the repo root (see the header of each build.ts), so the file
// is found the same way their other paths are.
export const FRONTEND_ENV_PATH: string = join(process.cwd(), ".env.frontend.local");
export const FRONTEND_PROD_ENV_PATH: string = join(process.cwd(), ".env.frontend.prod");
// The extension build reads only its key, from its own file (#171 D1).
export const EXTENSION_ENV_PATH: string = join(process.cwd(), ".env.extension");
export const EXTENSION_PROD_ENV_PATH: string = join(process.cwd(), ".env.extension.prod");

// Deploy commands select the production file for their child build. Ordinary builds use the
// local file. A missing file is not an error: the build uses its existing environment.
export function loadFrontendEnv(
    path: string = resolve(process.cwd(), process.env.RAIDEN_FRONTEND_ENV_FILE ?? ".env.frontend.local"),
): boolean {
    if (!existsSync(path)) {
        return false;
    }
    process.loadEnvFile(path);
    return true;
}
