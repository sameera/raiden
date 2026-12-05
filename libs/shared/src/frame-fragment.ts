import type { Theme } from "./raiden-page.ts";

// The address fragment the extension writes onto the page that frames the web view, in the format
// #180 D2 fixes: `#repo=<owner>/<name>&theme=<light|dark>`. It carries no token and no login.
const PART: RegExp = /^[A-Za-z0-9._-]+$/;

export interface FragmentRepo {
    owner: string;
    name: string;
}

function validPart(part: string | undefined): part is string {
    return part !== undefined && PART.test(part) && part !== "." && part !== "..";
}

// Writes the fragment from a repository web address such as https://github.com/acme/widgets. A
// repository that cannot be read leaves the fragment with the theme only.
export function writeFragment(repoUrl: string, theme: Theme): string {
    const params: URLSearchParams = new URLSearchParams();
    const repo: FragmentRepo | null = repoFromUrl(repoUrl);
    if (repo) {
        params.set("repo", `${repo.owner}/${repo.name}`);
    }
    params.set("theme", theme);
    return `#${params.toString().replace(/%2F/g, "/")}`;
}

function repoFromUrl(repoUrl: string): FragmentRepo | null {
    try {
        const [owner, name, ...rest]: string[] = new URL(repoUrl).pathname.split("/").filter(Boolean);
        return rest.length === 0 && validPart(owner) && validPart(name) ? { owner, name } : null;
    } catch {
        return null;
    }
}

// Reads the repository from a fragment. A missing or malformed repository is null.
export function fragmentRepo(hash: string): FragmentRepo | null {
    const params: URLSearchParams = new URLSearchParams(hash.startsWith("#") ? hash.slice(1) : hash);
    const [owner, name, ...rest]: string[] = (params.get("repo") ?? "").split("/");
    return rest.length === 0 && validPart(owner) && validPart(name) ? { owner, name } : null;
}
