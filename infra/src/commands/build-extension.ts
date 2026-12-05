// Build the shared extension for release. It holds no team value, so it reads nothing from AWS.
import { execFileSync } from "node:child_process";
import { FRONTEND_PROD_ENV_PATH, loadFrontendEnv } from "../../../scripts/env.ts";

// The release extension needs a stable ID, which only the extension key gives (#171 D4).
export function requireExtensionKey(env: NodeJS.ProcessEnv): void {
    if (!env.RAIDEN_EXTENSION_KEY) {
        throw new Error("RAIDEN_EXTENSION_KEY is required for a stable release extension ID.");
    }
}

async function main(): Promise<void> {
    if (process.argv.length > 3 || (process.argv[2] && process.argv[2] !== "--check")) {
        throw new Error("Usage: node infra/src/commands/build-extension.ts [--check]");
    }
    if (!loadFrontendEnv(FRONTEND_PROD_ENV_PATH)) {
        throw new Error(".env.frontend.prod is required for the production extension build.");
    }
    requireExtensionKey(process.env);
    if (process.argv[2] === "--check") return;
    execFileSync("pnpm", ["exec", "nx", "run", "extension:prod", "--skip-nx-cache"], { stdio: "inherit", env: process.env });
}

if (import.meta.url === `file://${process.argv[1]}`) {
    try {
        await main();
    } catch (err) {
        console.error(`Extension build failed: ${err instanceof Error ? err.message : String(err)}`);
        process.exitCode = 1;
    }
}
