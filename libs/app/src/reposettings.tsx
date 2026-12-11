// The repository settings (epic #263, story #266, D11): the objective limit, "Objectives per
// sprint". A goal editor may change it; everyone else sees it with no way to change it (G34).
import type { VNode } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { GitHubGateway } from "./gateway.ts";
import type { Repo } from "./repo.tsx";
import { DEFAULT_OBJECTIVE_LIMIT, syncGrooming } from "./groomingsync.ts";
import { finishedFor, recordEdit } from "./groomingcache.ts";
import { CAUSE_TEXT } from "./goals.ts";
import { MAX_LIMIT, MIN_LIMIT, saveObjectiveLimit } from "./objectives.ts";

type Known = { limit: number; mayEdit: boolean };

export function RepoSettings({ gateway, login, repo }: { gateway: GitHubGateway; login: string; repo: Repo }): VNode | null {
    const [known, setKnown] = useState<Known | null>(null);
    const [failed, setFailed] = useState<boolean>(false);
    const [text, setText] = useState<string>("");
    const [note, setNote] = useState<string>("");
    const [saving, setSaving] = useState<boolean>(false);
    useEffect(() => {
        let live: boolean = true;
        setKnown(null);
        setFailed(false);
        const cached = finishedFor(login, repo)?.sync;
        const show = (k: Known): void => {
            setKnown(k);
            setText(String(k.limit));
        };
        if (cached) {
            show({ limit: cached.objectiveLimit, mayEdit: cached.mayEdit });
        } else {
            void syncGrooming(gateway, repo).then((load) => {
                if (!live) {
                    return;
                }
                if (load.ok) {
                    show({ limit: load.objectiveLimit, mayEdit: load.mayEdit });
                } else {
                    setFailed(true);
                }
            });
        }
        return () => {
            live = false;
        };
    }, [gateway, login, repo.owner, repo.name, repo.url]);

    const value: number = Number(text);
    const valid: boolean = /^\d+$/.test(text.trim()) && value >= MIN_LIMIT && value <= MAX_LIMIT;
    const save = (): void => {
        if (!valid || saving) {
            return;
        }
        setSaving(true);
        setNote("");
        void saveObjectiveLimit(gateway, repo, value).then((result) => {
            setSaving(false);
            if (result.ok) {
                recordEdit(login, repo, { kind: "limit", at: Date.now(), limit: value });
                setKnown((k) => (k ? { ...k, limit: value } : k));
                setNote("Saved");
            } else {
                setNote(`Not saved. ${CAUSE_TEXT[result.cause]}`);
            }
        });
    };

    return (
        <section class="rd-settings-repo" aria-labelledby="rd-settings-repo-title">
            <h2 class="rd-text-small" id="rd-settings-repo-title">{`Repository ${repo.owner}/${repo.name}`}</h2>
            {failed ? (
                <p role="alert">Could not read this repository's settings.</p>
            ) : known === null ? (
                <p role="status">Reading settings…</p>
            ) : known.mayEdit ? (
                <div class="rd-settings-repo__row">
                    <label for="rd-objective-limit">Objectives per sprint</label>
                    <input
                        id="rd-objective-limit"
                        class="rd-input"
                        type="number"
                        min={MIN_LIMIT}
                        max={MAX_LIMIT}
                        step={1}
                        value={text}
                        aria-describedby="rd-objective-limit-help"
                        onInput={(e) => setText((e.currentTarget as HTMLInputElement).value)}
                    />
                    <button type="button" class="rd-btn rd-btn--sm" disabled={!valid || saving} onClick={save}>
                        Save
                    </button>
                    <p id="rd-objective-limit-help" class="rd-text-small">{`From ${MIN_LIMIT} to ${MAX_LIMIT}. A sprint with more objectives keeps them all.`}</p>
                    {note !== "" && <p role="status" class="rd-text-small">{note}</p>}
                </div>
            ) : (
                <p>
                    <span>Objectives per sprint: </span>
                    <b>{known.limit || DEFAULT_OBJECTIVE_LIMIT}</b>
                </p>
            )}
        </section>
    );
}
