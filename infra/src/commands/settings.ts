// `pnpm aws:settings` — gives the deployed backend its GitHub App settings. It takes no arguments
// and writes nothing to disk; the client secret comes from the production env file or a hidden prompt (G8).
import { readFile } from "node:fs/promises";
import { chooseAwsProfile } from "../profile.ts";
import { assertNoArguments, runSettings } from "../settings.ts";
import { openTerminal, type Terminal } from "../terminal.ts";

let term: Terminal | null = null;
try {
    assertNoArguments(process.argv.slice(2));
    await chooseAwsProfile();
    // Loaded after the profile is chosen, so the SDK clients see it.
    const { healthOk, putSecret, recycleFunction, stackOutputs } = await import("../aws.ts");
    term = openTerminal();
    const productionEnv = await readFile(".env.backend.prod", "utf8").catch((err: NodeJS.ErrnoException) => {
        if (err.code === "ENOENT") return null;
        throw err;
    });
    await runSettings({
        outputs: stackOutputs,
        ask: term.ask,
        askSecret: term.askSecret,
        putSecret,
        recycle: recycleFunction,
        health: (url: string) => healthOk(url),
        now: () => new Date().toISOString(),
        log: (line: string) => console.log(line),
    }, productionEnv);
} catch (err) {
    console.error(`Settings failed: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
} finally {
    term?.close();
}
