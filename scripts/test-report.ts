// JUnit-style test reports for `pnpm test`. Each suite writes one report under REPORT_DIR; the
// merged report goes to the path in NEXUS_TEST_REPORT, where `nexus test-run` reads each test's
// outcome.

export const REPORT_DIR = "dist/test-reports";
export const REPORT_ENV = "NEXUS_TEST_REPORT";

/** One `go test -json` event. */
export type GoEvent = {
    Action: string;
    Package?: string;
    Test?: string;
    Elapsed?: number;
    Output?: string;
};

type GoCase = { pkg: string; name: string; outcome: "pass" | "fail" | "skip"; elapsed: number; output: string };

export function escapeXml(text: string): string {
    return text
        .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

/** The JUnit report for a `go test -json` event stream: one suite per package, one case per test and subtest. */
export function goEventsToJunit(events: GoEvent[]): string {
    const output = new Map<string, string>();
    const cases: GoCase[] = [];
    for (const event of events) {
        if (!event.Package || !event.Test) continue;
        const key = `${event.Package}\u0000${event.Test}`;
        if (event.Action === "output") {
            output.set(key, (output.get(key) ?? "") + (event.Output ?? ""));
        } else if (event.Action === "pass" || event.Action === "fail" || event.Action === "skip") {
            cases.push({ pkg: event.Package, name: event.Test, outcome: event.Action, elapsed: event.Elapsed ?? 0, output: output.get(key) ?? "" });
        }
    }
    const suites = new Map<string, GoCase[]>();
    for (const c of cases) suites.set(c.pkg, [...(suites.get(c.pkg) ?? []), c]);
    const lines = ["<?xml version=\"1.0\" encoding=\"UTF-8\" ?>", "<testsuites name=\"go test\">"];
    for (const [pkg, list] of suites) {
        const failures = list.filter((c) => c.outcome === "fail").length;
        const skipped = list.filter((c) => c.outcome === "skip").length;
        lines.push(`    <testsuite name="${escapeXml(pkg)}" tests="${list.length}" failures="${failures}" errors="0" skipped="${skipped}">`);
        for (const c of list) {
            const open = `        <testcase classname="${escapeXml(pkg)}" name="${escapeXml(c.name)}" time="${c.elapsed}">`;
            if (c.outcome === "pass") lines.push(`${open}</testcase>`);
            else if (c.outcome === "skip") lines.push(`${open}<skipped/></testcase>`);
            else lines.push(`${open}<failure message="failed">${escapeXml(c.output)}</failure></testcase>`);
        }
        lines.push("    </testsuite>");
    }
    lines.push("</testsuites>", "");
    return lines.join("\n");
}

/** The body of a report: everything inside its root `testsuites` element, or its root `testsuite` element. */
function reportBody(xml: string): string {
    const text = xml.replace(/<\?xml[^>]*\?>/, "").trim();
    const wrapped = /^<testsuites\b[^>]*?(\/>|>([\s\S]*)<\/testsuites>)$/.exec(text);
    if (wrapped) return (wrapped[2] ?? "").trim();
    return /^<testsuite\b/.test(text) ? text : "";
}

/** One report holding the suites of every report given. */
export function mergeJunitReports(reports: string[]): string {
    const bodies = reports.map(reportBody).filter((body) => body !== "");
    return ["<?xml version=\"1.0\" encoding=\"UTF-8\" ?>", "<testsuites name=\"raiden\">", ...bodies, "</testsuites>", ""].join("\n");
}
