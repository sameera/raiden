// The repository's objective limit in Settings (epic #263, story #266, D5, D11). A goal editor may
// set it from 1 to 50. Everyone else sees it with no way to change it (G34).
import type { VNode } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { GitHubGateway } from "./gateway.ts";
import type { Repo } from "./repo.tsx";
import { recordEdit } from "./groomingcache.ts";
import { syncGrooming } from "./groomingsync.ts";
import { MAX_OBJECTIVE_LIMIT, OBJECTIVE_CAUSE_TEXT, saveLimit } from "./objectives.ts";
import { now } from "./timing.ts";

interface Props {
    gateway: GitHubGateway;
    repo: Repo;
    login: string;
}

type Load = { status: "loading" } | { status: "failed" } | { status: "ready"; limit: number; mayEdit: boolean };
type Outcome = { kind: "none" } | { kind: "saved" } | { kind: "invalid" } | { kind: "failed"; text: string };

const INVALID: string = `Enter a whole number from 1 to ${MAX_OBJECTIVE_LIMIT}.`;

export function ObjectiveLimitSetting({ gateway, repo, login }: Props): VNode {
    const [load, setLoad] = useState<Load>({ status: "loading" });
    const [text, setText] = useState<string>("");
    const [outcome, setOutcome] = useState<Outcome>({ kind: "none" });
    const [busy, setBusy] = useState<boolean>(false);
    useEffect(() => {
        let active: boolean = true;
        setLoad({ status: "loading" });
        void syncGrooming(gateway, repo).then((result) => {
            if (!active) {
                return;
            }
            if (result.ok) {
                setLoad({ status: "ready", limit: result.objectiveLimit, mayEdit: result.mayEdit });
                setText(String(result.objectiveLimit));
            } else {
                setLoad({ status: "failed" });
            }
        });
        return () => {
            active = false;
        };
    }, [gateway, repo.owner, repo.name, repo.url, login]);

    const save = (): void => {
        const value: string = text.trim();
        const limit: number = /^\d+$/.test(value) ? Number(value) : NaN;
        if (!Number.isInteger(limit) || limit < 1 || limit > MAX_OBJECTIVE_LIMIT) {
            setOutcome({ kind: "invalid" });
            return;
        }
        setBusy(true);
        void saveLimit(gateway, repo, limit).then((result) => {
            setBusy(false);
            if (result.ok) {
                recordEdit(login, repo, { kind: "limit", at: now(), value: result.limit });
                setLoad((was: Load) => (was.status === "ready" ? { ...was, limit: result.limit } : was));
                setOutcome({ kind: "saved" });
            } else {
                setOutcome({ kind: "failed", text: OBJECTIVE_CAUSE_TEXT[result.cause] });
            }
        });
    };

    return (
        <section class="rd-setting" aria-labelledby="rd-setting-limit">
            <h2 class="rd-text-axis" id="rd-setting-limit">
                Objectives per sprint
            </h2>
            {load.status === "loading" && <p role="status">Loading…</p>}
            {load.status === "failed" && <p role="alert">The limit could not be read.</p>}
            {load.status === "ready" && !load.mayEdit && (
                <p>
                    {`Each sprint in this repository holds at most ${load.limit} objectives. Only a person with the maintain or admin role on the repository can change it.`}
                </p>
            )}
            {load.status === "ready" && load.mayEdit && (
                <>
                    <p id="rd-setting-limit-note">{`Each sprint in ${repo.owner}/${repo.name} holds at most this many objectives, from 1 to ${MAX_OBJECTIVE_LIMIT}. Lowering it never deletes an objective.`}</p>
                    <div class="rd-setting__row">
                        <input
                            type="text"
                            inputMode="numeric"
                            class="rd-input"
                            aria-label="Objectives per sprint"
                            aria-describedby="rd-setting-limit-note"
                            value={text}
                            onInput={(e) => {
                                setText((e.currentTarget as HTMLInputElement).value);
                                setOutcome({ kind: "none" });
                            }}
                            onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                    e.preventDefault();
                                    save();
                                }
                            }}
                        />
                        <button type="button" class="rd-btn rd-btn--primary" disabled={busy} onClick={save}>
                            Save limit
                        </button>
                    </div>
                    {outcome.kind === "saved" && <p role="status">Saved</p>}
                    {outcome.kind === "invalid" && <p role="alert">{INVALID}</p>}
                    {outcome.kind === "failed" && <p role="alert">{`Not saved. ${outcome.text}`}</p>}
                </>
            )}
        </section>
    );
}
