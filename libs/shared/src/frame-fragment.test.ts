import { describe, expect, it } from "vitest";
import { fragmentRepo, writeFragment } from "./frame-fragment.ts";

describe("frame fragment", () => {
    it("writes the repository and the theme in the format #180 fixes", () => {
        expect(writeFragment("https://github.com/acme/widgets", "dark")).toBe("#repo=acme/widgets&theme=dark");
        expect(writeFragment("https://github.example.com/Acme/my.repo-1/", "light")).toBe(
            "#repo=Acme/my.repo-1&theme=light",
        );
    });
    it("writes only the theme when the repository cannot be read", () => {
        expect(writeFragment("not a url", "light")).toBe("#theme=light");
        expect(writeFragment("https://github.com/acme", "light")).toBe("#theme=light");
        expect(writeFragment("https://github.com/acme/widgets/issues", "light")).toBe("#theme=light");
    });
    it("reads back what it writes", () => {
        expect(fragmentRepo(writeFragment("https://github.com/acme/widgets", "dark"))).toEqual({
            owner: "acme",
            name: "widgets",
        });
    });
    it("reads a missing or malformed repository as none", () => {
        for (const hash of ["", "#", "#theme=dark", "#repo=acme", "#repo=acme/", "#repo=/x", "#repo=a/b/c", "#repo=../x", "#repo=a/..", "#repo=a b/c"]) {
            expect(fragmentRepo(hash)).toBeNull();
        }
    });
});
