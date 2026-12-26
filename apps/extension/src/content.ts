import { OPEN_OVERFLOW, RAIDEN_LINK, isRaidenAddress, raidenHref, sync, syncRaiden, type PageEnv } from "@raiden/shared";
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
    const path: string = location.pathname.replace(/\/+$/, "");
    // GitHub can update the URL before the Code link. Record the click in the
    // current URL so syncRaiden mounts only when the bar matches that repository.
    const base: string | undefined = path.match(/^\/[^/]+\/[^/]+/)?.[0];
    if (!base) {
        event.preventDefault();
        return;
    }
    const href: string = raidenHref(base);
    if (link.getAttribute("href") !== href) {
        link.setAttribute("href", href);
    }
    if (path !== base || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) {
        return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (link.closest('[role="menu"]')) {
        document.querySelector<HTMLButtonElement>(`nav[aria-label="Repository"] ${OPEN_OVERFLOW}`)?.click();
    }
    if (!isRaidenAddress(location, base)) {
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
