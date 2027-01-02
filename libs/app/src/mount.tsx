import { render } from "preact";
import { App } from "./app.tsx";
import type { PageId } from "./sidebar.tsx";
import type { GitHubGateway } from "./gateway.ts";
import type { SignInController } from "./signin.ts";
import { createRepoStore, repoFromUrl, type RepoStore } from "./repo.tsx";
import { appStarted } from "./timing.ts";
import { readBandFilters, type BandFilters } from "./bands.tsx";
import type { SavedCopyStore } from "./savedcopy.ts";
import { PeopleStoreContext, type PeopleStore } from "./peoplecopy.ts";

// A small key-value store for UI preferences that last across reloads. The host supplies it, so
// this library holds no extension-only code.
export interface PreferenceStore {
    get(key: string): Promise<unknown>;
    set(key: string, value: unknown): Promise<void>;
}

export interface AppOptions {
    initialPage?: PageId;
    // Stylesheet text for the isolated boundary: tokens, design-system components, app layout.
    css?: string;
    prefs?: PreferenceStore;
    // Where the last fresh Grooming answers are kept between visits (epic #253). The web view supplies it.
    saved?: SavedCopyStore;
    // Where the copy of the repository's people and teams is kept (epic #265). The web view supplies it.
    people?: PeopleStore;
    // The repository context (D1). The host keeps it current: the extension from the github.com page,
    // the web view from its drop-down. Without it, the context starts from repoUrl.
    repo?: RepoStore;
    // The web address of the repository the user is on, for example https://github.com/acme/widgets.
    // Used as the starting repository when the host gives no repo store. Without either, the
    // current repository is "none".
    repoUrl?: string;
    // Set by a host with no page around Raiden. Carries the icon the banner shows. The extension leaves it off.
    banner?: { icon: string };
    signInLogo?: string;
    // The Raiden R icon the Raiden Project indicator shows beside the repository name. Every host supplies it.
    projectIcon?: string;
    // The host's sign-in. Without it the shell shows no sign-in control.
    signIn?: SignInController;
    // The host's GitHub gateway. Every GitHub request a page makes goes through it.
    gateway?: GitHubGateway;
}

const SIDEBAR_COLLAPSED: string = "sidebarCollapsed";
const BACKLOG_WIDTH: string = "groomBacklogWidth";
const SHEET_WIDTH: string = "groomSheetWidth";
const ISSUE_WIDTH: string = "groomIssueWidth";
export const BAND_FILTERS: string = "groomBandFilters";

// Mounts the Raiden app into a shadow root (or any element). The stored preferences are read
// before the first render, so the page never flashes the wrong state. Returns a function that
// removes the app.
export async function mountApp(root: ShadowRoot | HTMLElement, options: AppOptions = {}): Promise<() => void> {
    appStarted();
    const [storedCollapsed, storedWidth, storedSheetWidth, storedIssueWidth, storedFilters]: unknown[] = await Promise.all([
        options.prefs?.get(SIDEBAR_COLLAPSED),
        options.prefs?.get(BACKLOG_WIDTH),
        options.prefs?.get(SHEET_WIDTH),
        options.prefs?.get(ISSUE_WIDTH),
        options.prefs?.get(BAND_FILTERS),
    ]);
    const bandFilters: BandFilters = readBandFilters(storedFilters);
    const collapsed: boolean = typeof storedCollapsed === "boolean" ? storedCollapsed : false;
    const backlogWidth: number | undefined =
        typeof storedWidth === "number" && Number.isFinite(storedWidth) ? storedWidth : undefined;
    const sheetWidth: number | undefined =
        typeof storedSheetWidth === "number" && Number.isFinite(storedSheetWidth) ? storedSheetWidth : undefined;
    const issueWidth: number | undefined =
        typeof storedIssueWidth === "number" && Number.isFinite(storedIssueWidth) ? storedIssueWidth : undefined;
    const doc: Document = root.ownerDocument;
    const style: HTMLStyleElement = doc.createElement("style");
    style.textContent = options.css ?? "";
    const container: HTMLElement = doc.createElement("div");
    container.className = "rd-root";
    // GitHub's keyboard shortcuts listen on the page. Raiden sits in a shadow root, so the page
    // cannot tell that a lead is typing in a field. Keys typed in a field stay inside Raiden.
    const keepInside = (e: KeyboardEvent): void => {
        const origin: EventTarget | undefined = e.composedPath()[0];
        if (origin instanceof HTMLInputElement || origin instanceof HTMLTextAreaElement) {
            e.stopPropagation();
        }
    };
    for (const type of ["keydown", "keyup", "keypress"]) {
        container.addEventListener(type, keepInside as EventListener);
    }
    root.append(style, container);
    render(
        <PeopleStoreContext.Provider value={options.people}>
        <App
            initialPage={options.initialPage}
            repo={options.repo ?? createRepoStore(repoFromUrl(options.repoUrl))}
            banner={options.banner}
            signInLogo={options.signInLogo}
            projectIcon={options.projectIcon}
            signIn={options.signIn}
            gateway={options.gateway}
            prefs={options.prefs}
            saved={options.saved}
            sidebarCollapsed={collapsed}
            onSidebarCollapsed={(value: boolean) => void options.prefs?.set(SIDEBAR_COLLAPSED, value)}
            backlogWidth={backlogWidth}
            onBacklogWidth={(value: number) => void options.prefs?.set(BACKLOG_WIDTH, value)}
            sheetWidth={sheetWidth}
            onSheetWidth={(value: number) => void options.prefs?.set(SHEET_WIDTH, value)}
            issueWidth={issueWidth}
            onIssueWidth={(value: number) => void options.prefs?.set(ISSUE_WIDTH, value)}
            bandFilters={bandFilters}
            onBandFilters={(value: BandFilters) => void options.prefs?.set(BAND_FILTERS, value)}
        />
        </PeopleStoreContext.Provider>,
        container,
    );
    return () => {
        render(null, container);
        container.remove();
        style.remove();
    };
}
