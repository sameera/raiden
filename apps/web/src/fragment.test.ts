import { describe, expect, it } from "vitest";
import { parseFragment } from "./fragment.ts";

describe("framed address fragment (D2)", () => {
    it("reads the repository and the theme", () => {
        expect(parseFragment("#repo=acme/widgets&theme=dark")).toEqual({
            repo: { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" },
            theme: "dark",
        });
    });

    it("treats a missing or malformed repository as none", () => {
        for (const hash of ["", "#", "#theme=light", "#repo=acme", "#repo=acme/", "#repo=/w", "#repo=a/b/c", "#repo=a%20b/c", "#repo=../x", "#repo=a/..", "#repo=a/b?x"]) {
            expect(parseFragment(hash).repo).toBeNull();
        }
    });

    it("treats a missing or unknown theme as the system preference", () => {
        for (const hash of ["", "#theme=auto", "#theme=", "#theme=DARK", "#repo=a/b"]) {
            expect(parseFragment(hash).theme).toBeNull();
        }
        expect(parseFragment("#theme=light").theme).toBe("light");
    });
});
