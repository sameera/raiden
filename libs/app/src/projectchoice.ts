// What the shell knows about whether a repository is on a Raiden Project (epic #291, story #294;
// D8, D9). Each answer is kept with the person and the repository it was asked for, in page
// memory only (G23). The shell shows the indicator from this and never from a guess.
import type { GitHubResult } from "@raiden/shared";
import type { GitHubGateway } from "./gateway.ts";
import type { Repo } from "./repo.tsx";

export const CHOICE_PATH: string = "/grooming/choice";

export type ChoiceValue = "loading" | "on" | "off" | "failed";
export type ChoiceMap = Record<string, "on" | "off" | "failed" | "loading">;
export type ChoiceEvent = { type: "ask"; key: string } | { type: "answer"; key: string; value: "on" | "off" | "failed" };

// The person and the repository an answer is for.
export function choiceKey(login: string, repo: Pick<Repo, "owner" | "name">): string {
    return `${login}|${repo.owner}/${repo.name}`;
}

// Once a repository is known to be on, nothing later removes it: only a different person or
// repository shows another answer (D8). A failed read never replaces an answer that gave the choice (D9).
export function reduceChoice(map: ChoiceMap, event: ChoiceEvent): ChoiceMap {
    const was: ChoiceValue | undefined = map[event.key];
    if (event.type === "ask") {
        return was === undefined || was === "failed" ? { ...map, [event.key]: "loading" } : map;
    }
    if (was === "on" || (was === "off" && event.value === "failed") || was === event.value) {
        return map;
    }
    return { ...map, [event.key]: event.value };
}

// An unasked key is "loading": the indicator's place stays empty until an answer arrives.
export function shownChoice(map: ChoiceMap, key: string | null): ChoiceValue {
    return (key !== null ? map[key] : undefined) ?? "loading";
}

// The choice read. A request that throws, or that GitHub or Raiden refuses, is "failed", never "off".
export async function readChoice(gateway: GitHubGateway, repo: Repo): Promise<"on" | "off" | "failed"> {
    let result: GitHubResult;
    try {
        result = await gateway.request({ to: "backend", path: CHOICE_PATH, method: "POST", body: { owner: repo.owner, name: repo.name } });
    } catch {
        return "failed";
    }
    if (!result.ok) {
        return "failed";
    }
    const body: unknown = result.body;
    const on: unknown = typeof body === "object" && body !== null ? (body as { onRaiden?: unknown }).onRaiden : undefined;
    return on === true ? "on" : on === false ? "off" : "failed";
}
