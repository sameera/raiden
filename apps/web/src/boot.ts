import { createRepoStore, mountApp, type PreferenceStore, type SavedCopyStore, type RepoStore, type SignInController, type GitHubGateway } from "@raiden/app";
import { parseFragment } from "./fragment.ts";
import { applyTheme } from "./theme.ts";

export interface WebOptions {
    css: string;
    prefs: PreferenceStore;
    saved?: SavedCopyStore;
    people?: SavedCopyStore;
    signIn?: SignInController;
    gateway?: GitHubGateway;
    // True when the web view runs inside a frame (D1). It then follows the repository and the theme
    // in the address fragment, has no banner and no repository menu, and loads no repository list.
    framed?: boolean;
}

export const HOST_ID: string = "raiden-web";
const FONT_STYLE_ID: string = "raiden-font";

// A shadow root ignores font declarations made inside it, so the display font is declared on the
// document, as the extension does. The file comes from the web view's own address.
function declareFont(doc: Document): void {
    if (doc.getElementById(FONT_STYLE_ID)) {
        return;
    }
    const style: HTMLStyleElement = doc.createElement("style");
    style.id = FONT_STYLE_ID;
    style.textContent =
        `@font-face{font-family:"Bricolage Grotesque";font-style:normal;font-weight:200 800;font-display:swap;` +
        `src:url(fonts/bricolage-grotesque.woff2) format("woff2")}`;
    doc.head.append(style);
}

// Opens the Raiden pages in a shadow root on the page. The theme is set before the shell mounts,
// and the shell reads the stored preferences before its first render.
export async function boot(doc: Document, win: Window, options: WebOptions): Promise<() => void> {
    declareFont(doc);
    const host: HTMLElement = doc.createElement("div");
    host.id = HOST_ID;
    const framed: boolean = options.framed === true;
    const stopTheme: () => void = applyTheme(host, win, framed);
    // The repository comes from the fragment, now and whenever it changes, with no reload (G8, G9).
    const repo: RepoStore | undefined = framed ? createRepoStore(parseFragment(win.location.hash).repo) : undefined;
    const followFragment = (): void => repo?.set(parseFragment(win.location.hash).repo);
    if (repo) {
        win.addEventListener("hashchange", followFragment);
    }
    doc.body.append(host);
    const unmount: () => void = await mountApp(host.attachShadow({ mode: "open" }), {
        css: options.css,
        prefs: options.prefs,
        saved: options.saved,
        people: options.people,
        signIn: options.signIn,
        gateway: options.gateway,
        repo,
        banner: framed ? undefined : { icon: "raiden-128x.png" },
        signInLogo: "./raiden.png",
        // The indicator needs the icon in the frame too, where no banner shows.
        projectIcon: "raiden-128x.png",
    });
    return () => {
        unmount();
        stopTheme();
        win.removeEventListener("hashchange", followFragment);
        host.remove();
    };
}
