import { OPEN_OVERFLOW, RAIDEN_LINK, findRepoNav, isRaidenAddress, raidenHref, sync, syncRaiden, type RepoNav, type PageEnv } from "@raiden/shared";
import { frameRuntime } from "./frame-runtime.ts";

// The Raiden tab shows an extension page that frames the owner's web view (#169 D1). This script
// gives that page only the repository and the theme. It uses no extension storage: the saved
// addresses are closed to content scripts (D3).
const runtime = frameRuntime(chrome.runtime.getURL("frame.html"));

const iconUrl: string = chrome.runtime.getURL("raiden-16x.svg");
const dark: MediaQueryList = window.matchMedia("(prefers-color-scheme: dark)");

function run(): void {
    sync(document, iconUrl);
    const env: PageEnv = { location, prefersDark: dark.matches };
    syncRaiden(document, env, runtime);
}

// GitHub re-renders the tab bar on in-page navigation and on hydration, which drops the
// injected tab. Re-sync on every DOM change, at most once per frame.
let scheduled: boolean = false;

function schedule(): void {
    if (scheduled) {
        return;
    }
    scheduled = true;
    requestAnimationFrame(() => {
        scheduled = false;
        run();
    });
}

// A query-only navigation from Code can leave the DOM unchanged. Handle that click
// before GitHub's router and mount immediately. Other paths need GitHub to load Code.
window.addEventListener("click", (event: MouseEvent) => {
    if (event.defaultPrevented || !(event.target instanceof Element)) {
        return;
    }
    const link: HTMLAnchorElement | null = event.target.closest(RAIDEN_LINK);
    if (!link) {
        return;
    }
    const repo: RepoNav | null = findRepoNav(document);
    const path: string = location.pathname.replace(/\/+$/, "");
    if (!repo || (path !== repo.base && !path.startsWith(`${repo.base}/`))) {
        // The old bar can briefly outlive its repository URL.
        event.preventDefault();
        return;
    }
    // The click can precede the observer's next animation frame.
    const href: string = raidenHref(repo.base);
    if (link.getAttribute("href") !== href) {
        link.setAttribute("href", href);
    }
    if (path !== repo.base || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) {
        return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (link.closest('[role="menu"]')) {
        repo.nav.querySelector<HTMLButtonElement>(OPEN_OVERFLOW)?.click();
    }
    if (!isRaidenAddress(location, repo.base)) {
        history.pushState(history.state, "", href);
    }
    run();
}, true);

new MutationObserver(schedule).observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["href", "aria-expanded", "aria-current", "data-color-mode", "data-light-theme", "data-dark-theme"],
});
window.addEventListener("resize", schedule);
window.addEventListener("popstate", schedule);
dark.addEventListener("change", schedule);
run();
