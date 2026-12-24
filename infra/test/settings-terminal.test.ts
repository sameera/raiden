// Epic #362, story #367: the settings command and the App for terminals.
import { describe, expect, it } from "vitest";
import { BACKEND_STACK } from "../src/names.ts";
import { runSettings, type SettingsDeps } from "../src/settings.ts";
import type { Outputs } from "../src/setup.ts";

const MAIN_SECRET: string = "main-secret-value";
const TERMINAL_SECRET: string = "terminal-secret-value";
const OUTPUTS: Outputs = {
    BackendUrl: "https://abc.lambda-url.us-east-1.on.aws/",
    FunctionName: "raiden-backend",
    ClientSecretArn: "arn:secret",
    SignInSettingsArn: "arn:settings",
    TerminalClientSecretArn: "arn:terminal",
};

interface Answers {
    terminalId?: string;
    terminalSecret?: string;
    useFile?: boolean;
    outputs?: Outputs;
}

function fake(answers: Answers) {
    const writes: Record<string, string> = {};
    const lines: string[] = [];
    const questions: string[] = [];
    let restarted: boolean = false;
    const deps: SettingsDeps = {
        outputs: async (stack: string): Promise<Outputs | null> =>
            stack === BACKEND_STACK ? (answers.outputs ?? OUTPUTS) : null,
        ask: async (question: string, suggested?: string): Promise<string> => {
            questions.push(question);
            if (question.startsWith("Use GitHub App settings")) return answers.useFile ? "yes" : "no";
            if (question === "GitHub App client ID") return "Iv1.main";
            if (question.startsWith("Client ID of the App for terminals")) return answers.terminalId ?? "";
            return suggested ?? "";
        },
        askSecret: async (question: string): Promise<string> => {
            questions.push(question);
            return question.includes("terminals") ? (answers.terminalSecret ?? "") : MAIN_SECRET;
        },
        putSecret: async (id: string, value: string): Promise<void> => {
            writes[id] = value;
        },
        recycle: async (): Promise<void> => {
            restarted = true;
        },
        health: async (): Promise<boolean> => true,
        now: () => "2026-12-24T10:00:00.000Z",
        log: (line: string) => {
            lines.push(line);
        },
    };
    return { deps, writes, lines, questions, restarted: () => restarted };
}

function envFile(terminalId: string, terminalSecret: string): string {
    return [
        "GITHUB_CLIENT_ID='Iv1.main'",
        `GITHUB_CLIENT_SECRET='${MAIN_SECRET}'`,
        "RAIDEN_ALLOWED_REDIRECTS='https://example.com/'",
        "RAIDEN_ALLOWED_ORIGINS='https://example.com'",
        `GITHUB_TERMINAL_CLIENT_ID='${terminalId}'`,
        `GITHUB_TERMINAL_CLIENT_SECRET='${terminalSecret}'`,
    ].join("\n");
}

const ON: string = "Saving daily updates is on.";
const OFF: string = "Saving daily updates is off";

describe("settings for the App for terminals", () => {
    it("asks after the existing questions and stores the secret on its own (362:G30)", async () => {
        const f = fake({ terminalId: "Iv23.term", terminalSecret: TERMINAL_SECRET });
        await runSettings(f.deps);
        expect(f.questions.slice(-2)).toEqual([
            "Client ID of the App for terminals (blank if none)",
            "Client secret of the App for terminals (hidden)",
        ]);
        expect(f.writes["arn:terminal"]).toBe(TERMINAL_SECRET);
        expect(f.writes["arn:secret"]).toBe(MAIN_SECRET);
        expect(JSON.parse(f.writes["arn:settings"]!).terminalClientId).toBe("Iv23.term");
        expect(f.writes["arn:settings"]).not.toContain(TERMINAL_SECRET);
        expect(f.lines.join("\n")).not.toContain(TERMINAL_SECRET);
    });

    it("takes both from the production file without printing the secret (362:G30)", async () => {
        const f = fake({ useFile: true });
        await runSettings(f.deps, envFile("Iv23.file", TERMINAL_SECRET));
        expect(f.writes["arn:terminal"]).toBe(TERMINAL_SECRET);
        expect(JSON.parse(f.writes["arn:settings"]!).terminalClientId).toBe("Iv23.file");
        expect(f.lines.join("\n")).not.toContain(TERMINAL_SECRET);
        expect(f.lines.at(-1)).toBe(ON);
    });

    it("writes nothing when given only half of the settings (362:G22)", async () => {
        for (const [answers, source] of [
            [{ terminalId: "Iv23.term", terminalSecret: "  " }, null],
            [{ useFile: true }, envFile("Iv23.file", "")],
            [{ useFile: true }, envFile("", TERMINAL_SECRET)],
        ] as const) {
            const f = fake(answers);
            await expect(runSettings(f.deps, source)).rejects.toThrow(/terminals/);
            expect(f.writes).toEqual({});
            expect(f.restarted()).toBe(false);
        }
    });

    it("writes nothing when both Apps have the same public ID (362:G22)", async () => {
        for (const [answers, source] of [
            [{ terminalId: "Iv1.main", terminalSecret: TERMINAL_SECRET }, null],
            [{ useFile: true }, envFile("Iv1.main", TERMINAL_SECRET)],
        ] as const) {
            const f = fake(answers);
            await expect(runSettings(f.deps, source)).rejects.toThrow(/same client ID/);
            expect(f.writes).toEqual({});
        }
    });

    it("property: it writes only when both values are present and the IDs differ, or both are blank (362:G22)", async () => {
        const ids: string[] = ["", "  ", "Iv1.main", " Iv1.main ", "Iv23.term", "Iv23.other"];
        const secrets: string[] = ["", "   ", TERMINAL_SECRET, ` ${TERMINAL_SECRET} `];
        for (const id of ids) {
            for (const secret of secrets) {
                for (const useFile of [true, false]) {
                    const f = fake({ terminalId: id, terminalSecret: secret, useFile });
                    const i: string = id.trim();
                    const s: string = secret.trim();
                    // A blank ID at the prompt asks for no secret, so no half exists there.
                    const accepted: boolean = i === "" ? !useFile || s === "" : s !== "" && i !== "Iv1.main";
                    const run = runSettings(f.deps, useFile ? envFile(id, secret) : null);
                    if (accepted) {
                        await run;
                        expect(f.writes["arn:terminal"]).toBe(i === "" ? undefined : s);
                        expect(f.lines.at(-1)!.startsWith(i === "" ? OFF : ON)).toBe(true);
                    } else {
                        await expect(run).rejects.toThrow();
                        expect(f.writes).toEqual({});
                    }
                }
            }
        }
    });

    it("ends by saying saving is off when no App for terminals is given (362:G23)", async () => {
        const f = fake({});
        await runSettings(f.deps);
        expect(f.lines.at(-1)!.startsWith(OFF)).toBe(true);
        expect(f.writes["arn:terminal"]).toBeUndefined();
        expect(JSON.parse(f.writes["arn:settings"]!)).not.toHaveProperty("terminalClientId");
    });

    it("ends by saying saving is on when both are given (362:G23)", async () => {
        const f = fake({ terminalId: "Iv23.term", terminalSecret: TERMINAL_SECRET });
        await runSettings(f.deps);
        expect(f.lines.at(-1)).toBe(ON);
    });

    it("stores main settings on a backend not yet updated, but refuses the App for terminals there (362:G21, 362:G22)", async () => {
        const { TerminalClientSecretArn: _omitted, ...old } = OUTPUTS;
        const without = fake({ outputs: old });
        await runSettings(without.deps);
        expect(without.writes["arn:secret"]).toBe(MAIN_SECRET);
        const withApp = fake({ outputs: old, terminalId: "Iv23.term", terminalSecret: TERMINAL_SECRET });
        await expect(runSettings(withApp.deps)).rejects.toThrow(/update-backend/);
        expect(withApp.writes).toEqual({});
    });
});
