import type { VNode } from "preact";
import { createContext } from "preact";
import { useCallback, useContext, useEffect, useRef, useState } from "preact/hooks";
import type { GitHubGateway } from "./gateway.ts";
import { choiceKey, readChoice, reduceChoice, shownChoice, type ChoiceMap, type ChoiceValue } from "./projectchoice.ts";
import { useRepo, type Repo } from "./repo.tsx";
import { Tooltip } from "./tooltip.tsx";

// What every page's eyebrow knows about the repository's planning choice (epic #291, story #294).
export interface ProjectChoice {
    status: ChoiceValue;
    // Asks the server again, after a failed read.
    retry(): void;
    // A fresh Grooming sync or a saved switch has answered for this repository.
    report(repo: Repo, onRaiden: boolean): void;
    // The icon the host supplies.
    icon: string | undefined;
}

export const ChoiceContext = createContext<ProjectChoice | undefined>(undefined);

// The shell's one choice read: sent when a page opens, the repository changes or someone signs in.
// Answers live in page memory, each for the person and repository it was asked for (D8, G23).
export function useProjectChoice(gateway: GitHubGateway | undefined, login: string | undefined, repo: Repo | null, page: string, icon: string | undefined): ProjectChoice {
    const [map, setMap] = useState<ChoiceMap>({});
    const [attempt, setAttempt] = useState<number>(0);
    const loginRef = useRef<string | undefined>(login);
    loginRef.current = login;
    useEffect(() => {
        setMap({});
    }, [login]);
    const owner: string | undefined = repo?.owner;
    const name: string | undefined = repo?.name;
    useEffect(() => {
        if (!gateway || !login || owner === undefined || name === undefined) {
            return;
        }
        const key: string = choiceKey(login, { owner, name });
        setMap((m) => reduceChoice(m, { type: "ask", key }));
        void readChoice(gateway, { owner, name, url: "" }).then((value) => setMap((m) => reduceChoice(m, { type: "answer", key, value })));
    }, [gateway, login, owner, name, page, attempt]);
    const report = useCallback((r: Repo, onRaiden: boolean): void => {
        const who: string | undefined = loginRef.current;
        if (who) {
            setMap((m) => reduceChoice(m, { type: "answer", key: choiceKey(who, r), value: onRaiden ? "on" : "off" }));
        }
    }, []);
    const retry = useCallback((): void => setAttempt((n) => n + 1), []);
    const status: ChoiceValue = shownChoice(map, login && owner !== undefined && name !== undefined ? choiceKey(login, { owner, name }) : null);
    return { status, retry, report, icon };
}

// A small Raiden R, drawn here when a host supplies no icon.
function FallbackMark(): VNode {
    return (
        <svg width="1em" height="1em" viewBox="0 0 16 16" role="img" aria-label="Raiden Project">
            <rect width="16" height="16" rx="3" fill="currentColor" />
            <text x="8" y="12" font-size="11" font-weight="700" text-anchor="middle" fill="var(--rd-canvas)">R</text>
        </svg>
    );
}

// The heading line above a page's title: the page and the repository, then the Raiden Project
// indicator, or the neutral line when Raiden could not check (D8, D9). Every page uses this one part.
export function Eyebrow({ name }: { name: string }): VNode {
    const repo: Repo | null = useRepo();
    const choice: ProjectChoice | undefined = useContext(ChoiceContext);
    return (
        <div class="rd-eyebrow rd-text-axis">
            <span class="rd-eyebrow__name">{name}</span>
            {repo && (
                <>
                    {" · "}
                    <span class="rd-eyebrow__repo">{`${repo.owner}/${repo.name}`}</span>
                </>
            )}
            {choice?.status === "on" && (
                <Tooltip text="Raiden Project" class="rd-eyebrow__mark">
                    <span class="rd-eyebrow__focus" tabIndex={0}>
                        {choice.icon ? <img src={choice.icon} alt="Raiden Project" /> : <FallbackMark />}
                    </span>
                </Tooltip>
            )}
            {choice?.status === "failed" && (
                <span class="rd-eyebrow__unknown" role="status">
                    Raiden could not check whether this repository is on a Raiden Project.
                    <button type="button" class="rd-btn rd-btn--ghost rd-btn--sm" onClick={choice.retry}>
                        Try again
                    </button>
                </span>
            )}
        </div>
    );
}
