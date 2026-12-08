import { describe, expect, it } from "vitest";
import { refParts } from "./links.tsx";

const WIDGETS = { owner: "acme", name: "widgets" };

describe("refParts: how an issue reference is shown", () => {
    it("shows an issue of the current repository as #number with no repository", () => {
        expect(refParts("Acme/Widgets", 12, WIDGETS)).toEqual({ num: "#12", repoLabel: null, fullRef: "#12" });
    });

    it("marks an issue of another repository of the same owner and names only that repository", () => {
        expect(refParts("acme/planning", 7, WIDGETS)).toEqual({ num: "↗7", repoLabel: "planning", fullRef: "acme/planning#7" });
    });

    it("names the owner too when the other repository has another owner", () => {
        expect(refParts("other/planning", 7, WIDGETS)).toEqual({ num: "↗7", repoLabel: "other/planning", fullRef: "other/planning#7" });
    });

    it("names the full repository when no repository is current", () => {
        expect(refParts("acme/planning", 7, null)).toEqual({ num: "↗7", repoLabel: "acme/planning", fullRef: "acme/planning#7" });
    });
});
