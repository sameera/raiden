import { createSignInController, type SavedCopyStore } from "@raiden/app";
import appCss from "@raiden/app/app.css";
import componentsCss from "@raiden/design-system/components.css";
import tokensCss from "@raiden/design-system/tokens.css";
import { boot } from "./boot.ts";
import { webPeopleCopies, webSavedCopies } from "./savedcopy.ts";
import { webPreferences } from "./prefs.ts";
import { webGateway } from "./gateway.ts";
import { isFramed } from "./frame.ts";
import { framedSignInPort, relayPopupReturn, type FramedSignInDeps } from "./popup-signin.ts";
import { finishReturn, sweepSavedCopies, wasSignedOut, webRecordStore, webSignInPort, type WebSignInDeps } from "./signin.ts";
import { registerWorker } from "./sw.ts";
import { teamSettings } from "./team-settings.ts";

// The identity of this build, set by the bundler. A saved Grooming copy is valid only for the build that wrote it.
declare const __RAIDEN_BUILD__: string | undefined;

const team = teamSettings();
const framed: boolean = isFramed(window);
const saved: SavedCopyStore = webSavedCopies(
    typeof __RAIDEN_BUILD__ === "undefined" ? "dev" : __RAIDEN_BUILD__,
    undefined,
    { records: webRecordStore(window.localStorage) },
);
const people: SavedCopyStore = webPeopleCopies(undefined, { records: webRecordStore(window.localStorage) });
const deps: WebSignInDeps = {
    settings: team,
    returnUrl: team.returnUrl || new URL("./", window.location.href).toString(),
    win: window,
    local: window.localStorage,
    session: window.sessionStorage,
    fetch: (input, init) => fetch(input, init),
    keepFragment: framed,
    saved,
    people,
};

// A return from GitHub is finished before the shell mounts, so the pages open already signed in
// or signed out, on the first page.
async function start(): Promise<void> {
    // A popup that GitHub returned to passes the result to the frame that opened it and closes.
    if (relayPopupReturn(window as unknown as FramedSignInDeps["win"], window.sessionStorage)) {
        return;
    }
    const { notice } = await finishReturn(deps);
    await sweepSavedCopies(deps);
    const gateway = webGateway(deps);
    // Framed, sign-in goes through a popup. Otherwise the whole page goes to GitHub and back.
    const port = framed ? framedSignInPort(deps as unknown as FramedSignInDeps, gateway) : webSignInPort(deps, gateway);
    await boot(document, window, {
        // Cover the viewport when a timeline tooltip extends the scroll area past the host.
        css: `${tokensCss}\n${componentsCss}\n${appCss}
            :host::before { content: ""; position: fixed; inset: 0; z-index: -1; background: var(--rd-canvas); }
        `,
        prefs: webPreferences(),
        saved,
        people,
        gateway,
        framed,
        signIn: createSignInController(port, { notice, signedOut: wasSignedOut(deps.session) }),
    });
}

void start();
void registerWorker(navigator);
