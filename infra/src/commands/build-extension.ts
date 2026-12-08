// Build the shared extension for release. It reads nothing from AWS. Its only team value is the
// optional built-in web view addresses (RAIDEN_WEB_VIEWS), which `loadExtensionEnv` checks.
import { execFileSync } from "node:child_process";
import { EXTENSION_PROD_ENV_PATH, loadExtensionEnv } from "../../../scripts/env.ts";

async function main(): Promise<void> {
    if (process.argv.length > 3 || (process.argv[2] && process.argv[2] !== "--check")) {
        throw new Error("Usage: node infra/src/commands/build-extension.ts [--check]");
    }
    // The release extension needs a stable ID, which only the extension key gives (#171 D4). A
    // malformed RAIDEN_WEB_VIEWS fails here too, so --check catches it before the build.
    loadExtensionEnv(EXTENSION_PROD_ENV_PATH);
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
