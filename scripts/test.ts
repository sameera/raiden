// `pnpm test`: runs every project's tests through Nx, then the scripts' own tests. Each suite
// writes a JUnit report under REPORT_DIR; Nx restores a cached project's report with its result.
// When NEXUS_TEST_REPORT names a file, the reports are merged into it. Exits non-zero when any
// suite fails.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { REPORT_DIR, REPORT_ENV, mergeJunitReports } from "./test-report.ts";

function run(command: string, args: string[]): number {
    const result = spawnSync(command, args, { stdio: "inherit" });
    if (result.error) console.error(`Could not run ${command}: ${result.error.message}`);
    return result.status ?? 1;
}

rmSync(REPORT_DIR, { recursive: true, force: true });
mkdirSync(REPORT_DIR, { recursive: true });

const statuses: number[] = [
    run("pnpm", ["exec", "nx", "run-many", "-t", "test"]),
    run(process.execPath, [
        "--test",
        "--test-reporter=spec", "--test-reporter-destination=stdout",
        "--test-reporter=junit", `--test-reporter-destination=${join(REPORT_DIR, "scripts.xml")}`,
        "scripts/release.test.ts", "scripts/test-report.test.ts", "scripts/env.test.ts",
    ]),
];

const target = process.env[REPORT_ENV];
if (target) {
    const reports = readdirSync(REPORT_DIR).filter((name) => name.endsWith(".xml")).sort()
        .map((name) => readFileSync(join(REPORT_DIR, name), "utf8"));
    if (!existsSync(dirname(target))) mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, mergeJunitReports(reports));
    console.log(`Test report: ${reports.length} suite reports merged into ${target}`);
}

process.exit(statuses.find((status) => status !== 0) ?? 0);
