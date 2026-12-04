// Build a team extension against the deployed backend and its GitHub App client ID.
import { execFileSync } from "node:child_process";
import { readSecret, stackOutputs } from "../aws.ts";
import { BACKEND_STACK } from "../names.ts";
import { readClientId } from "../web-build.ts";
import { FRONTEND_PROD_ENV_PATH, loadFrontendEnv } from "../../../scripts/env.ts";

async function main(): Promise<void> {
    if (process.argv.length > 3 || (process.argv[2] && process.argv[2] !== "--check")) {
        throw new Error("Usage: node infra/src/commands/build-extension.ts [--check]");
    }
    if (!loadFrontendEnv(FRONTEND_PROD_ENV_PATH)) {
        throw new Error(".env.frontend.prod is required for the production extension build.");
    }
    if (!process.env.RAIDEN_EXTENSION_KEY) {
        throw new Error("RAIDEN_EXTENSION_KEY is required for a stable release extension ID.");
    }
    const backend = await stackOutputs(BACKEND_STACK);
    if (!backend?.BackendUrl || !backend.SignInSettingsArn) {
        throw new Error("The backend is not deployed; run pnpm aws:setup first.");
    }
    const clientId = await readClientId(readSecret, backend);
    if (!clientId) throw new Error("No GitHub App client ID is configured; run pnpm aws:settings first.");
    if (process.argv[2] === "--check") return;
    execFileSync("pnpm", ["exec", "nx", "run", "extension:prod", "--skip-nx-cache"], {
        stdio: "inherit",
        env: {
            ...process.env,
            RAIDEN_BACKEND_URL: backend.BackendUrl,
            RAIDEN_GITHUB_CLIENT_ID: clientId,
        },
    });
}

try {
    await main();
} catch (err) {
    console.error(`Extension build failed: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
}
