import type { SavedCopyStore } from "@raiden/app";
import { createGitHubClient, type GitHubClient, type TeamSettings } from "@raiden/shared";
import { webRecordStore } from "./signin.ts";

export interface WebGatewayDeps {
    settings: TeamSettings;
    local: Storage;
    fetch: typeof fetch;
    // Emptied when a refused renewal removes the sign-in (epic #253, D8).
    saved?: SavedCopyStore;
    // The copies of people and teams, emptied the same way (epic #265, D10).
    people?: SavedCopyStore;
}

// The web view runs the shared GitHub client in the page. The record comes from its own storage.
export function webGateway(deps: WebGatewayDeps): GitHubClient {
    const locks = globalThis.navigator?.locks;
    return createGitHubClient({
        settings: deps.settings,
        records: webRecordStore(deps.local, deps.saved, deps.people),
        fetch: deps.fetch,
        withRefreshLock: locks ? (run) => locks.request("raiden:signin-refresh", run) : undefined,
    });
}
