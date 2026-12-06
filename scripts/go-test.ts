// Runs `go test -json` with the given arguments, prints what `go test` would, and writes a JUnit
// report to the path given first. Exits with go's status.
//
//     node scripts/go-test.ts <report.xml> ./...

import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { createInterface } from "node:readline";
import { type GoEvent, goEventsToJunit } from "./test-report.ts";

const [reportPath, ...args] = process.argv.slice(2);
if (!reportPath) {
    console.error("Usage: node scripts/go-test.ts <report.xml> [go test arguments]");
    process.exit(2);
}

const go = spawn("go", ["test", "-json", ...args], { stdio: ["ignore", "pipe", "inherit"] });
const events: GoEvent[] = [];
const output = new Map<string, string>();

createInterface({ input: go.stdout }).on("line", (line: string) => {
    let event: GoEvent;
    try {
        event = JSON.parse(line) as GoEvent;
    } catch {
        process.stdout.write(`${line}\n`);
        return;
    }
    events.push(event);
    const text = event.Output ?? "";
    if (!event.Test) {
        // Package lines and build errors print as they come, as plain `go test` prints them.
        if (event.Action === "output" || event.Action === "build-output") process.stdout.write(text);
        return;
    }
    const key = `${event.Package}\u0000${event.Test}`;
    if (event.Action === "output") output.set(key, (output.get(key) ?? "") + text);
    else if (event.Action === "fail") process.stdout.write(output.get(key) ?? "");
});

go.on("error", (error: Error) => {
    console.error(`Could not run go: ${error.message}`);
    process.exit(1);
});

go.on("close", (code: number | null) => {
    mkdirSync(dirname(reportPath), { recursive: true });
    writeFileSync(reportPath, goEventsToJunit(events));
    process.exit(code ?? 1);
});
