import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { FRONTEND_ENV_PATH, FRONTEND_PROD_ENV_PATH } from "../../scripts/env.ts";
import { devServer } from "./proxy.ts";

function settings(path: string) {
    const env = parseEnv(readFileSync(path, "utf8"));
    return {
        backend: new URL(env.RAIDEN_BACKEND_URL ?? ""),
        origin: new URL(env.RAIDEN_WEB_RETURN_URL ?? "").origin,
        clientId: env.RAIDEN_GITHUB_CLIENT_ID,
    };
}

const local = settings(FRONTEND_ENV_PATH);
const live = process.argv.includes("--live") ? settings(FRONTEND_PROD_ENV_PATH) : undefined;
if (live && (live.clientId !== local.clientId || live.backend.protocol !== "https:")) {
    throw new Error("Live mode requires matching GitHub client IDs and an HTTPS production backend.");
}
const address = new URL(local.origin);
devServer(local, live).listen(Number(address.port || 80), "127.0.0.1", () => {
    console.log("Serving", local.origin);
    if (live) console.warn("LIVE backend enabled. Writes affect production. Run pnpm local:server for sign-in.");
    console.log("Backend:", (live ?? local).backend.origin);
});
