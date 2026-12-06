import assert from "node:assert/strict";
import { test } from "node:test";
import { goEventsToJunit, mergeJunitReports } from "./test-report.ts";

test("writes one case per Go test and subtest, with failed output and skips", () => {
    const xml = goEventsToJunit([
        { Action: "run", Package: "raiden/h", Test: "TestA" },
        { Action: "output", Package: "raiden/h", Test: "TestA/keeps_<order>_(206:G21)", Output: "want 1 & got 2\n" },
        { Action: "fail", Package: "raiden/h", Test: "TestA/keeps_<order>_(206:G21)", Elapsed: 0.01 },
        { Action: "fail", Package: "raiden/h", Test: "TestA", Elapsed: 0.02 },
        { Action: "skip", Package: "raiden/h", Test: "TestB" },
        { Action: "pass", Package: "raiden/x", Test: "TestC" },
        { Action: "output", Package: "raiden/x", Output: "ok raiden/x\n" },
        { Action: "pass", Package: "raiden/x" },
    ]);
    assert.match(xml, /<testcase classname="raiden\/h" name="TestA\/keeps_&lt;order&gt;_\(206:G21\)" time="0.01"><failure message="failed">want 1 &amp; got 2\n<\/failure><\/testcase>/);
    assert.match(xml, /name="TestB" time="0"><skipped\/><\/testcase>/);
    assert.match(xml, /<testsuite name="raiden\/x" tests="1" failures="0"/);
    assert.equal(xml.match(/<testcase /g)?.length, 4);
});

test("merges the suites of every report under one root", () => {
    const vitest = "<?xml version=\"1.0\" ?>\n<testsuites name=\"vitest tests\">\n<testsuite name=\"a\"><testcase name=\"x (1:G1)\"/></testsuite>\n</testsuites>";
    const bare = "<testsuite name=\"b\"><testcase name=\"y\"/></testsuite>";
    const merged = mergeJunitReports([vitest, bare, "<testsuites/>", "not a report"]);
    assert.equal(merged.match(/<testsuites\b/g)?.length, 1);
    assert.equal(merged.match(/<testcase /g)?.length, 2);
    assert.match(merged, /^<\?xml[^>]*\?>\n<testsuites name="raiden">\n<testsuite name="a">/);
});
