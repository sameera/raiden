// Story #281 of epic #265: the setup guide asks for exactly one new App permission (265:G30).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const appSetup: string = readFileSync("docs/setup/github-app.md", "utf8");
const context: string = readFileSync("docs/product/context.md", "utf8");

function section(heading: RegExp): string {
    const lines: string[] = appSetup.split("\n");
    const start: number = lines.findIndex((l) => /^#+ /.test(l) && heading.test(l));
    expect(start, `section ${heading}`).toBeGreaterThanOrEqual(0);
    const level: number = lines[start]!.indexOf(" ");
    const rest: string[] = lines.slice(start + 1);
    const end: number = rest.findIndex((l) => /^#+ /.test(l) && l.indexOf(" ") <= level);
    return (end < 0 ? rest : rest.slice(0, end)).join("\n");
}

describe("the setup guide asks for organization members read-only and nothing else new (265:G30)", () => {
    const register: string = section(/register the app/i);
    const orgEntries: string[] = register.split("\n").filter((l) => /^\s*-\s+\*\*[^*]+:\*\*/.test(l));

    it("lists organization members read-only beside organization Projects, and adds no other organization entry", () => {
        const org: string = register.slice(register.indexOf("**Organization permissions**"));
        expect(org).toMatch(/\*\*Members:\*\*\s*Read-only/);
        expect(org).toMatch(/\*\*Projects:\*\*\s*Read and write/);
        const names: string[] = [...org.split("\n\n").slice(0, 1).join("\n").matchAll(/^\s*-\s+\*\*([^:*]+):\*\*\s*(.+)$/gm)].map((m) => `${m[1]}: ${m[2]}`);
        expect(names).toEqual(["Members: Read-only", "Projects: Read and write"]);
    });

    it("keeps the repository entries as they were and adds no write permission", () => {
        expect(orgEntries.filter((l) => /Issues|Projects|Metadata/.test(l)).length).toBeGreaterThanOrEqual(3);
        expect(register).toMatch(/\*\*Issues:\*\* Read and write/);
        expect(register).toMatch(/\*\*Metadata:\*\* Read-only/);
        expect(register).not.toMatch(/Members:\*\*\s*Read and write/);
        expect(register).toMatch(/Grant no other write permission/);
    });

    it("has an upgrade section: the owner approves, then every lead signs out and in", () => {
        const upgrade: string = appSetup.split("\n").filter((l) => /Upgrading a deployment set up before the owner menu/.test(l)).join("");
        expect(upgrade).not.toBe("");
        const text: string = appSetup.slice(appSetup.indexOf("Upgrading a deployment set up before the owner menu"));
        expect(text.slice(0, 900)).toMatch(/Members/);
        expect(text.slice(0, 900)).toMatch(/owner must approve|owner must then approve/);
        expect(text.slice(0, 900)).toMatch(/sign out and sign in again/);
        expect(text.slice(0, 900)).toMatch(/teams are not available yet/i);
    });

    it("names the read in the product context's permission row", () => {
        const row: string = context.split("\n").find((l) => l.startsWith("| GitHub App permissions")) ?? "";
        expect(row).toMatch(/organization members/i);
    });
});
