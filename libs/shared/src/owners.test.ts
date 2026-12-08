import { describe, expect, it } from "vitest";
import {
    addressFor,
    checkAddress,
    checkOwner,
    listAddresses,
    mergeAddresses,
    parseBuiltInAddresses,
    readSavedAddresses,
    withAddress,
    withoutAddress,
} from "./owners.ts";

describe("checkAddress", () => {
    it("accepts an https address and drops the fragment", () => {
        expect(checkAddress(" https://raiden.team.example/app#/x ")).toEqual({
            ok: true,
            address: "https://raiden.team.example/app",
        });
    });
    it("accepts an address on localhost, with or without https", () => {
        expect(checkAddress("http://localhost:8080")).toEqual({ ok: true, address: "http://localhost:8080/" });
        expect(checkAddress("https://localhost")).toEqual({ ok: true, address: "https://localhost/" });
    });
    it("refuses an address that is neither https nor on localhost, and says why", () => {
        for (const text of ["http://raiden.team.example", "http://127.0.0.1:8080", "http://[::1]", "ftp://x.example"]) {
            const result = checkAddress(text);
            expect(result.ok).toBe(false);
            expect(!result.ok && result.reason).toMatch(/https|localhost/);
        }
    });
    it("refuses a host that only starts with localhost", () => {
        expect(checkAddress("http://localhost.evil.example").ok).toBe(false);
    });
    it("refuses a user name or password", () => {
        for (const text of ["https://me@raiden.example", "https://me:pw@raiden.example"]) {
            const result = checkAddress(text);
            expect(result.ok).toBe(false);
            expect(!result.ok && result.reason).toMatch(/user name or password/);
        }
    });
    it("refuses text that is not an address", () => {
        expect(checkAddress("raiden.example").ok).toBe(false);
        expect(checkAddress("").ok).toBe(false);
    });
});

describe("checkOwner", () => {
    it("accepts GitHub owner names", () => {
        for (const owner of ["acme", "Acme-Corp", "a", "a1-b2", "x".repeat(39)]) {
            expect(checkOwner(owner).ok).toBe(true);
        }
    });
    it("refuses everything else", () => {
        for (const owner of ["", "-acme", "acme-", "ac--me", "ac me", "acme/widgets", "a_b", "x".repeat(40), "é"]) {
            expect(checkOwner(owner).ok).toBe(false);
        }
    });
});

describe("saved addresses", () => {
    it("share one entry between owners that differ only in letter case, and the last save wins", () => {
        const first = withAddress({}, "Acme", "https://a.example/");
        const second = withAddress(first, "acme", "https://b.example/");
        expect(listAddresses(second)).toEqual([{ owner: "acme", address: "https://b.example/" }]);
        expect(addressFor(second, "ACME")).toEqual({ owner: "acme", address: "https://b.example/" });
    });
    it("lets one address serve several owners", () => {
        const saved = withAddress(withAddress({}, "b", "https://x.example/"), "a", "https://x.example/");
        expect(listAddresses(saved).map((e) => e.owner)).toEqual(["a", "b"]);
    });
    it("removes only the named owner, whatever its letter case", () => {
        const saved = withAddress(withAddress({}, "Acme", "https://a.example/"), "beta", "https://b.example/");
        expect(listAddresses(withoutAddress(saved, "acme")).map((e) => e.owner)).toEqual(["beta"]);
    });
    it("finds nothing for an owner named like an object property", () => {
        expect(addressFor({}, "constructor")).toBeUndefined();
        expect(addressFor({}, "__proto__")).toBeUndefined();
    });
    it("keeps only well-formed entries when reading storage", () => {
        const raw = {
            acme: { owner: "Acme", address: "https://a.example/" },
            wrongkey: { owner: "beta", address: "https://b.example/" },
            bad: { owner: "-x", address: "https://c.example/" },
            nope: 3,
            nil: null,
        };
        expect(readSavedAddresses(raw)).toEqual({ acme: raw.acme });
        expect(readSavedAddresses(undefined)).toEqual({});
        expect(readSavedAddresses("x")).toEqual({});
    });
});

describe("parseBuiltInAddresses", () => {
    it("reads owner=address pairs and allows whitespace", () => {
        const result = parseBuiltInAddresses(" acme=https://a.example , Octo-Org = https://b.example/x#f ,");
        expect(result).toEqual({
            ok: true,
            addresses: {
                acme: { owner: "acme", address: "https://a.example/" },
                "octo-org": { owner: "Octo-Org", address: "https://b.example/x" },
            },
        });
    });
    it("gives an empty map for empty text", () => {
        expect(parseBuiltInAddresses("")).toEqual({ ok: true, addresses: {} });
        expect(parseBuiltInAddresses("  ")).toEqual({ ok: true, addresses: {} });
    });
    it("rejects an item without =, naming it", () => {
        expect(parseBuiltInAddresses("acme")).toMatchObject({ ok: false, reason: expect.stringContaining('"acme"') });
    });
    it("rejects a bad owner, naming it", () => {
        expect(parseBuiltInAddresses("-x=https://a.example")).toMatchObject({
            ok: false,
            reason: expect.stringContaining('"-x"'),
        });
    });
    it("rejects a bad address, naming the owner", () => {
        expect(parseBuiltInAddresses("acme=http://a.example")).toMatchObject({
            ok: false,
            reason: expect.stringContaining('"acme"'),
        });
        expect(parseBuiltInAddresses("acme=")).toMatchObject({ ok: false });
    });
    it("rejects the same owner twice, whatever the letter case", () => {
        expect(parseBuiltInAddresses("acme=https://a.example,ACME=https://b.example")).toMatchObject({
            ok: false,
            reason: expect.stringContaining("twice"),
        });
    });
});

describe("mergeAddresses", () => {
    const builtIn = {
        acme: { owner: "acme", address: "https://built.example/" },
        beta: { owner: "beta", address: "https://beta.example/" },
    };
    it("lets a saved address replace the built-in one", () => {
        const saved = { acme: { owner: "Acme", address: "https://mine.example/" } };
        expect(mergeAddresses(builtIn, saved)).toEqual({ ...builtIn, ...saved });
        expect(mergeAddresses(builtIn, {})).toEqual(builtIn);
    });
});
