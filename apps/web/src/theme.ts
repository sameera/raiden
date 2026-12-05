import { parseFragment } from "./fragment.ts";

// Outside a frame the web view has no GitHub color mode to follow, so the theme is the system
// preference only. In framed mode (D7) the theme comes from the address fragment, and the system
// preference is used only while the fragment names no valid theme (G10).
export function applyTheme(host: HTMLElement, win: Window, framed: boolean = false): () => void {
    const query: MediaQueryList = win.matchMedia("(prefers-color-scheme: dark)");
    const set = (): void => {
        const named: "light" | "dark" | null = framed ? parseFragment(win.location.hash).theme : null;
        host.setAttribute("data-theme", named ?? (query.matches ? "dark" : "light"));
    };
    set();
    query.addEventListener("change", set);
    if (framed) {
        win.addEventListener("hashchange", set);
    }
    return () => {
        query.removeEventListener("change", set);
        win.removeEventListener("hashchange", set);
    };
}
