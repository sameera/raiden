// Epic #291, story #294: what the shell knows about a repository's planning choice (D8, D9).
import { describe, expect, it } from "vitest";
import { CHOICE_PATH, choiceKey, reduceChoice, shownChoice, type ChoiceEvent, type ChoiceMap, type ChoiceValue } from "./projectchoice.ts";

// A small seeded generator, so a failing sequence can be replayed.
function lcg(seed: number): () => number {
    let x: number = seed;
    return () => {
        x = (x * 1664525 + 1013904223) % 4294967296;
        return x / 4294967296;
    };
}

const KEYS: string[] = ["ada|acme/widgets", "ada|acme/gadgets", "bob|acme/widgets"];
const ANSWERS: ("on" | "off" | "failed")[] = ["on", "off", "failed"];

function sequence(seed: number, length: number): ChoiceEvent[] {
    const rnd: () => number = lcg(seed);
    const out: ChoiceEvent[] = [];
    for (let i = 0; i < length; i++) {
        const key: string = KEYS[Math.floor(rnd() * KEYS.length)]!;
        out.push(rnd() < 0.3 ? { type: "ask", key } : { type: "answer", key, value: ANSWERS[Math.floor(rnd() * ANSWERS.length)]! });
    }
    return out;
}

describe("the choice of a repository, for any order of asks and answers", () => {
    it("shows on for a person and repository only after an answer said on for that same person and repository (291:G21)", () => {
        for (let seed = 1; seed <= 300; seed++) {
            const events: ChoiceEvent[] = sequence(seed, 25);
            let map: ChoiceMap = {};
            const told: Set<string> = new Set();
            for (const e of events) {
                map = reduceChoice(map, e);
                if (e.type === "answer" && e.value === "on") {
                    told.add(e.key);
                }
                for (const key of KEYS) {
                    expect(shownChoice(map, key) === "on", `seed ${seed} key ${key}`).toBe(told.has(key));
                }
            }
        }
    });

    it("never shows on or off while the choice is unknown, and shows failed only when no answer gave the choice (291:G21, 291:G24)", () => {
        for (let seed = 1; seed <= 300; seed++) {
            let map: ChoiceMap = {};
            const known: Set<string> = new Set();
            for (const e of sequence(seed, 25)) {
                map = reduceChoice(map, e);
                if (e.type === "answer" && e.value !== "failed") {
                    known.add(e.key);
                }
            }
            for (const key of KEYS) {
                const shown: ChoiceValue = shownChoice(map, key);
                if (!known.has(key)) {
                    expect(shown === "on" || shown === "off", `seed ${seed} key ${key}`).toBe(false);
                } else {
                    expect(shown === "failed" || shown === "loading", `seed ${seed} key ${key}`).toBe(false);
                }
            }
        }
    });

    it("keeps on once a repository is known to be on, whatever answer or ask comes later (291:G20, 291:G21)", () => {
        for (let seed = 1; seed <= 300; seed++) {
            let map: ChoiceMap = reduceChoice({}, { type: "answer", key: KEYS[0]!, value: "on" });
            for (const e of sequence(seed, 25)) {
                map = reduceChoice(map, e);
                expect(shownChoice(map, KEYS[0]!), `seed ${seed}`).toBe("on");
            }
        }
    });

    it("tells a person and a repository apart, so another repository never inherits an answer (291:G21)", () => {
        const map: ChoiceMap = reduceChoice({}, { type: "answer", key: choiceKey("ada", { owner: "acme", name: "widgets" }), value: "on" });
        expect(shownChoice(map, choiceKey("ada", { owner: "acme", name: "gadgets" }))).toBe("loading");
        expect(shownChoice(map, choiceKey("bob", { owner: "acme", name: "widgets" }))).toBe("loading");
        expect(CHOICE_PATH).toBe("/grooming/choice");
    });
});
