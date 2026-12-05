// `pnpm aws:update-web` — builds the web view against the deployment and uploads it. It never
// touches the backend, its code or its settings (G16), and never reads the client secret (G9).
import { chooseAwsProfile } from "../profile.ts";
import { deployArgs, runCdk } from "../cdk.ts";
import { runWebUpdate } from "../update-web.ts";

try {
    await chooseAwsProfile();
    // Loaded after the profile is chosen, so the SDK clients see it.
    const {
        buildWeb,
        deleteObjects,
        invalidateAll,
        lastInvalidated,
        listLocal,
        listRemote,
        newestObject,
        putObject,
        readSecret,
        stackOutputs,
    } = await import("../aws.ts");
    const result = await runWebUpdate({
        deploy: (stack: string, env?: Record<string, string>) => runCdk(deployArgs(stack), env),
        outputs: stackOutputs,
        readSecret,
        buildWeb: (env) => buildWeb({ ...env, RAIDEN_FRONTEND_ENV_FILE: ".env.frontend.prod" }),
        listLocal,
        listRemote,
        putObject,
        deleteObjects,
        newestObject,
        lastInvalidated,
        invalidate: invalidateAll,
        log: (line: string) => console.log(line),
    });
    console.log(`Web view address: ${result.webViewUrl}`);
} catch (err) {
    console.error(`Web view update failed: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
}
