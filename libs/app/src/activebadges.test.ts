// The Active Sprint page's status badges (epic #363, story #386, D11).
import { describe, expect, it } from "vitest";
import { badgeOf, type Badge, type ClosingPull } from "./activebadges.ts";

// A small seeded generator, so a failing world can be read again.
function seeded(seed: number): (below: number) => number {
    let state: number = seed;
    return (below: number): number => {
        state = (state * 1103515245 + 12345) % 2147483648;
        return Math.floor((state / 2147483648) * below);
    };
}

const BADGES: Badge[] = ["To do", "Needs design", "In progress", "In review", "Done"];
const LABELS: string[] = ["in-progress", "In-Progress", "needs-design", "NEEDS-DESIGN", "epic", "help wanted", "in progress", "needs-design-later"];

interface World {
    issue: { state: string; labels: string[] };
    pulls: ClosingPull[];
}

function world(seed: number): World {
    const random = seeded(seed);
    return {
        issue: { state: random(4) === 0 ? "CLOSED" : "OPEN", labels: LABELS.filter(() => random(4) === 0) },
        pulls: Array.from({ length: random(4) }, () => ({ state: ["OPEN", "MERGED", "CLOSED"][random(3)]!, draft: random(2) === 0 })),
    };
}

const each = (check: (w: World, badge: Badge, seed: number) => void): void => {
    for (let seed = 1; seed <= 3000; seed++) {
        const w: World = world(seed);
        check(w, badgeOf(w.issue, w.pulls), seed);
    }
};
const has = (w: World, name: string): boolean => w.issue.labels.some((l) => l.toLowerCase() === name);
const open = (w: World, draft: boolean): boolean => w.pulls.some((p) => p.state === "OPEN" && p.draft === draft);

describe("status badges", () => {
    it("gives every issue exactly one of the five badges (363:G25)", () => {
        const seen: Set<Badge> = new Set();
        each((_, badge, seed) => {
            expect(BADGES, `seed ${seed}`).toContain(badge);
            seen.add(badge);
        });
        expect(seen.size).toBe(BADGES.length);
    });

    it("reads Done for a closed issue, whatever its labels and pull requests (363:G26)", () => {
        each((w, badge, seed) => {
            expect(badge === "Done", `seed ${seed}`).toBe(w.issue.state === "CLOSED");
        });
    });

    it("reads In review for an open issue with an open, ready pull request (363:G27)", () => {
        each((w, badge, seed) => {
            expect(badge === "In review", `seed ${seed}`).toBe(w.issue.state === "OPEN" && open(w, false));
        });
    });

    it("reads any other open issue from its draft and its two labels, in order (363:G28)", () => {
        each((w, badge, seed) => {
            if (w.issue.state !== "OPEN" || open(w, false)) {
                return;
            }
            const want: Badge = has(w, "in-progress") || open(w, true) ? "In progress" : has(w, "needs-design") ? "Needs design" : "To do";
            expect(badge, `seed ${seed}`).toBe(want);
        });
    });

    it("never changes a badge for a merged or closed pull request (363:G29)", () => {
        each((w, badge, seed) => {
            expect(badgeOf(w.issue, w.pulls.filter((p) => p.state === "OPEN")), `seed ${seed}`).toBe(badge);
        });
    });
});
