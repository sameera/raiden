import { describe, expect, it } from "vitest";
import { parseProfiles, selectProfile, type ProfileDeps } from "../src/profile.ts";

const CONFIG = "[default]\nregion=us-east-1\n[profile dev]\nregion=us-east-1\n[sso-session corp]\nx=1\n";
const CREDENTIALS = "[default]\naws_access_key_id=A\n[ops]\naws_access_key_id=B\n";

class Exit extends Error {
    code: number;
    constructor(code: number) {
        super(`exit ${code}`);
        this.code = code;
    }
}

function fake(over: Partial<ProfileDeps> = {}, answer = "") {
    const out = { asked: 0, lines: [] as string[], errors: [] as string[] };
    const files: Record<string, string> = { "/h/.aws/config": CONFIG, "/h/.aws/credentials": CREDENTIALS };
    const deps: ProfileDeps = {
        env: {},
        isTTY: true,
        ask: async () => {
            out.asked++;
            return answer;
        },
        readFile: (path) => files[path] ?? null,
        home: "/h",
        log: (line) => out.lines.push(line),
        error: (line) => out.errors.push(line),
        exit: (code) => {
            throw new Exit(code);
        },
        ...over,
    };
    return { deps, out };
}

describe("selectProfile", () => {
    it("uses the profile from .env.backend.prod without asking", async () => {
        const { deps, out } = fake({
            readFile: (path) => path === ".env.backend.prod"
                ? "GITHUB_CLIENT_ID='example'\nRAIDEN_AWS_PROFILE='dev'\n"
                : path === "/h/.aws/config" ? CONFIG : CREDENTIALS,
        });
        await selectProfile(deps);
        expect(out.asked).toBe(0);
        expect(deps.env.AWS_PROFILE).toBe("dev");
        expect(out.lines).toEqual(["Using AWS profile dev."]);
    });

    it("reports a missing profile configured in .env.backend.prod", async () => {
        const { deps, out } = fake({
            readFile: (path) => path === ".env.backend.prod" ? "RAIDEN_AWS_PROFILE='missing'" :
                path === "/h/.aws/config" ? CONFIG : CREDENTIALS,
        });
        await expect(selectProfile(deps)).rejects.toMatchObject({ code: 1 });
        expect(out.asked).toBe(0);
        expect(out.errors[0]).toContain('AWS profile "missing" from .env.backend.prod was not found');
    });

    it("uses AWS_PROFILE without asking when there is no terminal", async () => {
        const { deps, out } = fake({ env: { AWS_PROFILE: "dev" }, isTTY: false });
        await selectProfile(deps);
        expect(out.asked).toBe(0);
        expect(out.lines).toEqual(["Using AWS profile dev."]);
    });

    it("offers AWS_PROFILE as the default answer", async () => {
        const questions: string[] = [];
        const { deps } = fake({
            env: { AWS_PROFILE: "ops" },
            ask: async (q) => {
                questions.push(q);
                return "";
            },
        });
        await selectProfile(deps);
        expect(questions).toEqual(["AWS Profile [ops]: "]);
        expect(deps.env.AWS_PROFILE).toBe("ops");
    });

    it("lets the answer override AWS_PROFILE", async () => {
        const { deps } = fake({ env: { AWS_PROFILE: "ops" } }, "dev");
        await selectProfile(deps);
        expect(deps.env.AWS_PROFILE).toBe("dev");
    });

    it("uses environment keys without asking", async () => {
        const { deps, out } = fake({ env: { AWS_ACCESS_KEY_ID: "A" } });
        await selectProfile(deps);
        expect(out.asked).toBe(0);
        expect(deps.env.AWS_PROFILE).toBeUndefined();
        expect(out.lines).toEqual(["Using AWS keys from the environment."]);
    });

    it("sets default for an empty answer", async () => {
        const { deps } = fake({}, "");
        await selectProfile(deps);
        expect(deps.env.AWS_PROFILE).toBe("default");
    });

    it("sets a named profile", async () => {
        const { deps, out } = fake({}, " dev ");
        await selectProfile(deps);
        expect(deps.env.AWS_PROFILE).toBe("dev");
        expect(out.lines).toEqual(["Using AWS profile dev."]);
    });

    it("exits with an error that lists the profiles found", async () => {
        const { deps, out } = fake({}, "nope");
        await expect(selectProfile(deps)).rejects.toMatchObject({ code: 1 });
        expect(deps.env.AWS_PROFILE).toBeUndefined();
        expect(out.errors[0]).toContain("default, dev, ops");
    });

    it("does not ask without a terminal", async () => {
        const { deps, out } = fake({ isTTY: false });
        await selectProfile(deps);
        expect(out.asked).toBe(0);
        expect(out.lines).toEqual(["Using the default AWS credentials."]);
    });

    it("honours AWS_CONFIG_FILE and AWS_SHARED_CREDENTIALS_FILE", async () => {
        const { deps } = fake({ env: { AWS_CONFIG_FILE: "/x/c", AWS_SHARED_CREDENTIALS_FILE: "/x/k" }, readFile: (p) => (p === "/x/c" ? "[profile a]" : p === "/x/k" ? "[b]" : null) }, "b");
        await selectProfile(deps);
        expect(deps.env.AWS_PROFILE).toBe("b");
    });
});

describe("parseProfiles", () => {
    it("reads the profile and bare forms and skips other sections", () => {
        expect(parseProfiles(CONFIG)).toEqual(["default", "dev"]);
        expect(parseProfiles(CREDENTIALS)).toEqual(["default", "ops"]);
    });
});
