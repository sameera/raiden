import { sync, syncRaiden, type PageEnv } from "@raiden/shared";
import { frameRuntime } from "./frame-runtime.ts";

// The Raiden tab shows an extension page that frames the owner's web view (#169 D1). This script
// gives that page only the repository and the theme. It uses no extension storage: the saved
// addresses are closed to content scripts (D3).
const runtime = frameRuntime(chrome.runtime.getURL("frame.html"));

const dark: MediaQueryList = window.matchMedia("(prefers-color-scheme: dark)");

function run(): void {
    sync(document, chrome.runtime.getURL("raiden-16x.svg"));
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

new MutationObserver(schedule).observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["aria-expanded", "aria-current", "data-color-mode", "data-light-theme", "data-dark-theme"],
});
window.addEventListener("resize", schedule);
window.addEventListener("popstate", schedule);
dark.addEventListener("change", schedule);
run();
