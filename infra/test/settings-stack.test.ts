// Story #98: the settings stores in the backend stack (D6, G7, G12).
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { App } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";
import { BackendStack } from "../src/backend-stack.ts";
import { BACKEND_STACK } from "../src/names.ts";
import { parseSecretStore } from "../src/secret-store.ts";

const dir: string = mkdtempSync(join(tmpdir(), "raiden-infra-"));
writeFileSync(join(dir, "lambda.zip"), "placeholder");
const template: Template = Template.fromStack(
    new BackendStack(new App(), BACKEND_STACK, { codePath: join(dir, "lambda.zip") }),
);

describe("settings stores", () => {
    it("creates exactly three stores with no value, which the stack never writes (D6)", () => {
        const secrets = template.findResources("AWS::SecretsManager::Secret");
        expect(Object.keys(secrets)).toHaveLength(3);
        for (const s of Object.values(secrets) as any[]) {
            expect(s.Properties.SecretString).toBeUndefined();
            expect(s.Properties.GenerateSecretString).toBeUndefined();
        }
        expect(JSON.stringify(template.toJSON())).not.toContain("SecretString");
    });

    it("names the stores, not their values, in the function's configuration (G7)", () => {
        template.hasResourceProperties("AWS::Lambda::Function", {
            Environment: {
                Variables: Match.objectLike({
                    RAIDEN_CLIENT_SECRET_ID: Match.anyValue(),
                    RAIDEN_SIGNIN_SETTINGS_ID: Match.anyValue(),
                }),
            },
        });
        const fn = Object.values(template.findResources("AWS::Lambda::Function"))[0] as any;
        const names: string[] = Object.keys(fn.Properties.Environment.Variables);
        expect(names.some((n) => /GITHUB_CLIENT_SECRET|GITHUB_CLIENT_ID/.test(n))).toBe(false);
    });

    it("lets the role read only its three stores (G12)", () => {
        const statements = Object.values(template.findResources("AWS::IAM::Policy")).flatMap(
            (p: any) => p.Properties.PolicyDocument.Statement as any[],
        );
        const reads = statements.filter((s) => [s.Action].flat().some((a: string) => a.startsWith("secretsmanager:")));
        expect(reads.flatMap((s) => [s.Action].flat())).toEqual(["secretsmanager:GetSecretValue"]);
        expect([reads[0].Resource].flat()).toHaveLength(3);
    });

    it("outputs the store identifiers the settings and web view commands need", () => {
        template.hasOutput("ClientSecretArn", {});
        template.hasOutput("SignInSettingsArn", {});
    });
});

describe("settings stores in SSM", () => {
    const ssm: Template = Template.fromStack(
        new BackendStack(new App(), BACKEND_STACK, { codePath: join(dir, "lambda.zip"), secretStore: "ssm" }),
    );

    it("creates no secret and no parameter, so a deploy never resets a setting", () => {
        ssm.resourceCountIs("AWS::SecretsManager::Secret", 0);
        ssm.resourceCountIs("AWS::SSM::Parameter", 0);
    });

    it("names the three parameters to the function and the commands", () => {
        ssm.hasResourceProperties("AWS::Lambda::Function", {
            Environment: {
                Variables: Match.objectLike({
                    RAIDEN_CLIENT_SECRET_ID: "/raiden/github-client-secret",
                    RAIDEN_SIGNIN_SETTINGS_ID: "/raiden/signin-settings",
                }),
            },
        });
        ssm.hasOutput("ClientSecretArn", { Value: "/raiden/github-client-secret" });
        ssm.hasOutput("SignInSettingsArn", { Value: "/raiden/signin-settings" });
    });

    it("lets the role read only its three parameters", () => {
        const statements = Object.values(ssm.findResources("AWS::IAM::Policy")).flatMap(
            (p: any) => p.Properties.PolicyDocument.Statement as any[],
        );
        const actions: string[] = statements.flatMap((s) => [s.Action].flat());
        expect(actions.filter((a) => /^(ssm|secretsmanager):/.test(a))).toEqual(["ssm:GetParameter"]);
        const resources: unknown[] = [statements.find((s) => s.Action === "ssm:GetParameter").Resource].flat();
        expect(resources).toHaveLength(3);
        expect(JSON.stringify(resources)).toContain("parameter/raiden/github-client-secret");
        expect(JSON.stringify(resources)).toContain("parameter/raiden/signin-settings");
    });
});

describe("the terminal App's secret store", () => {
    it("is named to the function, never its value, in either store (362:G30)", () => {
        const ssm: Template = Template.fromStack(
            new BackendStack(new App(), BACKEND_STACK, { codePath: join(dir, "lambda.zip"), secretStore: "ssm" }),
        );
        for (const t of [template, ssm]) {
            t.hasResourceProperties("AWS::Lambda::Function", {
                Environment: { Variables: Match.objectLike({ RAIDEN_TERMINAL_SECRET_ID: Match.anyValue() }) },
            });
            t.hasOutput("TerminalClientSecretArn", {});
            const json: string = JSON.stringify(t.toJSON());
            expect(json).not.toContain("GITHUB_TERMINAL_CLIENT_SECRET");
            expect(json).not.toContain("SecretString");
        }
        ssm.hasOutput("TerminalClientSecretArn", { Value: "/raiden/github-terminal-client-secret" });
    });
});

describe("RAIDEN_SECRET_STORE", () => {
    it("defaults to Secrets Manager and accepts ssm", () => {
        expect(parseSecretStore(undefined)).toBe("secrets-manager");
        expect(parseSecretStore("")).toBe("secrets-manager");
        expect(parseSecretStore("ssm")).toBe("ssm");
    });

    it("refuses any other value", () => {
        expect(() => parseSecretStore("SMS")).toThrow(/RAIDEN_SECRET_STORE/);
    });
});
