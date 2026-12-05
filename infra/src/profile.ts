// Picks the AWS profile for an `aws:*` command, before any AWS call. The user is trusted to know
// which profile they want; the account is not checked.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseEnv } from "node:util";
import { openTerminal } from "./terminal.ts";

export interface ProfileDeps {
    env: Record<string, string | undefined>;
    isTTY: boolean;
    ask: (question: string) => Promise<string>;
    // The file's text, or null when it cannot be read.
    readFile: (path: string) => string | null;
    home: string;
    log: (line: string) => void;
    error: (line: string) => void;
    exit: (code: number) => never;
}

// Profile names in an AWS config or credentials file: `[default]`, `[profile x]` and `[x]`.
// Other sections (`[sso-session x]`, `[services x]`) are not profiles.
export function parseProfiles(text: string): string[] {
    const names: string[] = [];
    for (const line of text.split(/\r?\n/)) {
        const section = /^\s*\[([^\]]+)\]/.exec(line)?.[1].trim();
        if (!section) continue;
        const name = section.startsWith("profile ") ? section.slice("profile ".length).trim() : section;
        if (name && !/\s/.test(name)) names.push(name);
    }
    return names;
}

function knownProfiles(deps: ProfileDeps): string[] {
    const configPath = deps.env.AWS_CONFIG_FILE || join(deps.home, ".aws", "config");
    const credentialsPath = deps.env.AWS_SHARED_CREDENTIALS_FILE || join(deps.home, ".aws", "credentials");
    const names = new Set<string>();
    for (const path of [configPath, credentialsPath]) {
        for (const name of parseProfiles(deps.readFile(path) ?? "")) names.add(name);
    }
    return [...names];
}

export async function selectProfile(deps: ProfileDeps): Promise<void> {
    const { env } = deps;
    if (env.AWS_PROFILE && !deps.isTTY) {
        deps.log(`Using AWS profile ${env.AWS_PROFILE}.`);
        return;
    }
    if (!env.AWS_PROFILE && env.AWS_ACCESS_KEY_ID) {
        deps.log("Using AWS keys from the environment.");
        return;
    }
    if (!env.AWS_PROFILE) {
        const productionEnv = deps.readFile(".env.backend.prod");
        const configuredProfile = productionEnv ? parseEnv(productionEnv).RAIDEN_AWS_PROFILE?.trim() : undefined;
        if (configuredProfile) {
            const found = knownProfiles(deps);
            if (!found.includes(configuredProfile)) {
                deps.error(
                    `AWS profile "${configuredProfile}" from .env.backend.prod was not found. Profiles found: ${found.length > 0 ? found.join(", ") : "none"}.`,
                );
                deps.exit(1);
            }
            env.AWS_PROFILE = configuredProfile;
            deps.log(`Using AWS profile ${configuredProfile}.`);
            return;
        }
    }
    if (!deps.isTTY) {
        deps.log("Using the default AWS credentials.");
        return;
    }
    // AWS_PROFILE, when set, is the suggested answer.
    const fallback = env.AWS_PROFILE || "default";
    const name = (await deps.ask(`AWS Profile [${fallback}]: `)).trim() || fallback;
    const found = knownProfiles(deps);
    if (!found.includes(name)) {
        deps.error(
            `AWS profile "${name}" was not found. Profiles found: ${found.length > 0 ? found.join(", ") : "none"}.`,
        );
        deps.exit(1);
    }
    env.AWS_PROFILE = name;
    deps.log(`Using AWS profile ${name}.`);
}

// The real dependencies. The terminal is closed before this returns, so a command can open its own.
export async function chooseAwsProfile(): Promise<void> {
    let term: ReturnType<typeof openTerminal> | null = null;
    try {
        await selectProfile({
            env: process.env,
            isTTY: Boolean(process.stdin.isTTY),
            ask: (question) => {
                term = openTerminal();
                return term.ask(question.replace(/: $/, ""));
            },
            readFile: (path) => {
                try {
                    return readFileSync(path, "utf8");
                } catch {
                    return null;
                }
            },
            home: homedir(),
            log: (line) => console.log(line),
            error: (line) => console.error(line),
            exit: (code) => process.exit(code),
        });
    } finally {
        (term as ReturnType<typeof openTerminal> | null)?.close();
    }
}
