// The Projects section of Settings in the web view (epic #351, story #352): every reachable
// project with a tick box that says whether the repository picker shows it.
import type { VNode } from "preact";
import type { Repo } from "./repo.tsx";

interface PickerSettingsProps {
    repos: Repo[];
    loading: boolean;
    // Null until the stored choice is read. No box shows before then.
    excluded: ReadonlySet<string> | null;
    onShow: (address: string, shown: boolean) => void;
}

export function PickerSettings({ repos, loading, excluded, onShow }: PickerSettingsProps): VNode {
    return (
        <section class="rd-settings-projects" aria-labelledby="rd-settings-projects-title">
            <h2 class="rd-text-small" id="rd-settings-projects-title">Projects in the picker</h2>
            <p>Untick a project to leave it out of the picker. The choice is saved in this browser only.</p>
            {!excluded || repos.length === 0 ? (
                <p role="status">{loading || !excluded ? "Loading repositories" : "No repositories to show"}</p>
            ) : (
                <ul>
                    {repos.map((repo: Repo) => {
                        const address: string = `${repo.owner}/${repo.name}`;
                        return (
                            <li key={address}>
                                <label class="rd-text-body">
                                    <input type="checkbox" checked={!excluded.has(address)} onChange={(e) => onShow(address, e.currentTarget.checked)} />
                                    {address}
                                </label>
                            </li>
                        );
                    })}
                </ul>
            )}
        </section>
    );
}
