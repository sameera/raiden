import type { Repo } from "@raiden/app";

// The format of the address fragment in framed mode (D2): `#repo=<owner>/<name>&theme=<light|dark>`.
// The extension writes it (#169). It carries no token and no login.
export interface Fragment {
    repo: Repo | null;
    theme: "light" | "dark" | null;
}

const PART: RegExp = /^[A-Za-z0-9._-]+$/;

// Reads the fragment. A missing or malformed repository is "none". A missing or unknown theme is
// null, which means the system preference.
export function parseFragment(hash: string): Fragment {
    const params: URLSearchParams = new URLSearchParams(hash.startsWith("#") ? hash.slice(1) : hash);
    const theme: string | null = params.get("theme");
    const [owner, name, ...rest]: string[] = (params.get("repo") ?? "").split("/");
    const valid: boolean =
        !!owner && !!name && rest.length === 0 && PART.test(owner) && PART.test(name) && name !== "." && name !== ".." && owner !== "." && owner !== "..";
    return {
        repo: valid ? { owner: owner!, name: name!, url: `https://github.com/${owner}/${name}` } : null,
        theme: theme === "light" || theme === "dark" ? theme : null,
    };
}
