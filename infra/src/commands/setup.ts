// `pnpm aws:setup` — creates or updates the whole deployment. Running it again on an unchanged
// deployment changes nothing (G2).
import { chooseAwsProfile } from "../profile.ts";
import { bootstrapArgs, deployArgs, runCdk } from "../cdk.ts";
import { runSetup } from "../setup.ts";

try {
    await chooseAwsProfile();
    // Loaded after the profile is chosen, so the SDK clients see it.
    const {
        bootstrapExists,
        buildWeb,
        deleteObjects,
        healthOk,
        invalidateAll,
        lastInvalidated,
        listLocal,
        listRemote,
        newestObject,
        putObject,
        readSecret,
        stackOutputs,
    } = await import("../aws.ts");
    await runSetup({
        bootstrapExists,
        bootstrap: () => runCdk(bootstrapArgs()),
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
        health: (url: string) => healthOk(url),
        log: (line: string) => console.log(line),
    });
} catch (err) {
    console.error(`Setup failed: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
}
