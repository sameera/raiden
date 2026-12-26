// Story #102: the deployment guide (D14, G26, R1, R2).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const guide: string = readFileSync("docs/setup/deploy-aws.md", "utf8");
const appSetup: string = readFileSync("docs/setup/github-app.md", "utf8");
const scripts: Record<string, string> = JSON.parse(readFileSync("package.json", "utf8")).scripts;

function section(heading: RegExp): string {
    const lines: string[] = guide.split("\n");
    const start: number = lines.findIndex((l) => /^#+ /.test(l) && heading.test(l));
    expect(start, `section ${heading}`).toBeGreaterThanOrEqual(0);
    const level: number = lines[start]!.indexOf(" ");
    const rest: string[] = lines.slice(start + 1);
    const end: number = rest.findIndex((l) => /^#+ /.test(l) && l.indexOf(" ") <= level);
    return (end < 0 ? rest : rest.slice(0, end)).join("\n");
}

describe("deployment guide", () => {
    it("names only commands that exist", () => {
        const named: string[] = [...guide.matchAll(/pnpm (aws:[a-z-]+)/g)].map((m) => m[1]!);
        expect(new Set(named)).toEqual(new Set(["aws:setup", "aws:settings", "aws:update-backend", "aws:update-web"]));
        for (const n of named) {
            expect(scripts[n], n).toBeDefined();
        }
    });

    it("gives the first-run order: setup, register the callback, settings, web view upload", () => {
        const first: string = section(/first/i);
        const order: number[] = [
            first.indexOf("pnpm aws:setup"),
            first.search(/callback URL/i),
            first.indexOf("pnpm aws:settings"),
            first.lastIndexOf("pnpm aws:setup"),
        ];
        expect(order.every((i) => i >= 0)).toBe(true);
        expect([...order].sort((a, b) => a - b)).toEqual(order);
        expect(order[3]).toBeGreaterThan(order[2]!);
    });

    it("covers the settings change and both update deploys", () => {
        expect(section(/settings/i)).toContain("pnpm aws:settings");
        expect(section(/update the backend/i)).toContain("pnpm aws:update-backend");
        expect(section(/update the web view/i)).toContain("pnpm aws:update-web");
    });

    it("says to update the backend before the web view for members-only updates, and what rolling back opens (393:G20)", () => {
        const flat: string = section(/update the backend/i).replace(/\s+/g, " ");
        const start: number = flat.indexOf("When a release limits daily updates on a public repository to its members");
        expect(start).toBeGreaterThanOrEqual(0);
        const text: string = flat.slice(start);
        expect(text).toMatch(/^[^:]*update the backend before the web view: run `pnpm aws:update-backend`, then `pnpm aws:update-web`/);
        expect(text).toContain("A newer web view in front of an older backend cannot open Active Sprint for anyone");
        expect(text).toContain("Rolling the backend back opens the updates on a public repository to every signed-in GitHub user again");
    });

    it("gives the recovery for new backend code that fails its health check (R2)", () => {
        expect(section(/update the backend/i)).toMatch(/previous commit/i);
    });

    it("names the AWS permissions for each phase (D14)", () => {
        const perms: string = section(/permissions/i);
        expect(perms).toMatch(/bootstrap/i);
        for (const action of [
            "cloudformation:DescribeStacks",
            "sts:AssumeRole",
            "secretsmanager:PutSecretValue",
            "secretsmanager:GetSecretValue",
            "lambda:GetFunctionConfiguration",
            "lambda:UpdateFunctionConfiguration",
            "s3:ListBucket",
            "s3:PutObject",
            "s3:DeleteObject",
            "cloudfront:CreateInvalidation",
            "cloudfront:GetInvalidation",
        ]) {
            expect(perms, action).toContain(action);
        }
    });

    it("names every right the commands' waiters and checks call, and the secrets with their ARN suffix (#102 AC3)", () => {
        const perms: string = section(/permissions/i);
        expect(perms).toContain("`lambda:GetFunction`");
        expect(perms).toContain("`cloudfront:ListInvalidations`");
        expect(perms).toContain("`raiden/github-client-secret-*`");
        expect(perms).toContain("`raiden/signin-settings-*`");
        expect(perms).not.toMatch(/`raiden\/(github-client-secret|signin-settings)`/);
    });

    it("names the bootstrap resources and their administrator rights (R1)", () => {
        const boot: string = section(/bootstrap/i);
        expect(boot).toContain("CDKToolkit");
        expect(boot).toMatch(/staging bucket/i);
        expect(boot).toMatch(/AdministratorAccess/);
    });

    it("names what a lead needs on the machine", () => {
        for (const tool of ["Node", "pnpm", "Go"]) {
            expect(guide).toContain(tool);
        }
    });

    it("is linked from the GitHub App setup page, whose settings section points to the settings command", () => {
        expect(appSetup).toContain("deploy-aws.md");
        const start: number = appSetup.indexOf("## Give the backend its settings");
        const end: number = appSetup.indexOf("\n## ", start + 1);
        expect(appSetup.slice(start, end)).toContain("pnpm aws:settings");
    });

    // Epic #171: one shared extension build, a per-team web view build (G15, G16, G17).
    describe("shared extension build", () => {
        const localDev: string = readFileSync("docs/system/local-dev.md", "utf8");
        const frontendExample: string = readFileSync(".env.frontend.example", "utf8");
        const buildTable = (): string[] => appSetup.split("\n").filter((l) => /^\| `RAIDEN_/.test(l));

        it("lists the backend address and client ID as web view settings only (G15)", () => {
            for (const name of ["RAIDEN_GITHUB_CLIENT_ID", "RAIDEN_BACKEND_URL"]) {
                const row: string = buildTable().find((l) => l.includes(`\`${name}\``))!;
                expect(row, name).toContain("web view only");
                expect(row, name).not.toMatch(/extension,|, extension/);
            }
            expect(frontendExample).toMatch(/web view settings/i);
        });

        it("builds the extension with no backend address and no client ID (G16)", () => {
            const build: string = section(/build the extension/i);
            expect(build).not.toContain("RAIDEN_BACKEND_URL");
            expect(build).not.toContain("RAIDEN_GITHUB_CLIENT_ID");
            expect(localDev).not.toMatch(/extension[^\n]*RAIDEN_BACKEND_URL/i);
        });

        it("says the key fixes the extension ID and the web view needs it to allow framing (G17)", () => {
            expect(appSetup).toMatch(/Fix the extension ID[\s\S]*allows framing only by the\s+extension with one ID/);
            expect(section(/build the extension/i)).toMatch(/fixes the extension ID/);
            expect(section(/build the extension/i)).toMatch(/allows framing only by that ID/);
        });

        it("no longer asks for the extension's return address or origin (G17)", () => {
            const setup: string = appSetup.slice(appSetup.indexOf("## Register the App"), appSetup.indexOf("## Fix the extension ID"));
            expect(setup).not.toContain("chromiumapp.org");
            expect(setup).not.toContain("chrome-extension://");
            const first: string = section(/first deployment/i);
            expect(first).not.toMatch(/keep its/i);
            expect(localDev).not.toMatch(/Add `https:\/\/<extension-id>/);
        });

        it("says one team builds the extension and every team enters that build's ID", () => {
            expect(appSetup).toMatch(/one team can build the extension/i);
            expect(section(/build the extension/i)).toMatch(/enters that build's ID/);
        });
    });
});
