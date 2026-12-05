import { writeFragment, type RaidenRuntime, type Theme } from "@raiden/shared";

const STYLE: string =
    ":host{display:block}" +
    "iframe{display:block;width:100%;height:calc(100vh - 180px);min-height:480px;border:0;color-scheme:normal}";

// The page host's runtime on github.com (#169 D1). It places a frame to the extension's frame page
// and gives it only the repository and the theme, in the address fragment. It reads and writes no
// extension storage and never names a web view address: the frame page chooses that from the owner.
// A repository or theme change rewrites only the fragment, so nothing reloads (D2).
export function frameRuntime(framePageUrl: string): RaidenRuntime {
    const address = (repoUrl: string, theme: Theme): string => `${framePageUrl}${writeFragment(repoUrl, theme)}`;
    return {
        mount(root: ShadowRoot, repoUrl: string, theme: Theme): void {
            const doc: Document = root.ownerDocument;
            const style: HTMLStyleElement = doc.createElement("style");
            style.textContent = STYLE;
            const frame: HTMLIFrameElement = doc.createElement("iframe");
            frame.title = "Raiden";
            frame.src = address(repoUrl, theme);
            root.append(style, frame);
        },
        update(root: ShadowRoot, repoUrl: string, theme: Theme): void {
            const frame: HTMLIFrameElement | null = root.querySelector("iframe");
            const next: string = address(repoUrl, theme);
            if (frame && frame.src !== next) {
                frame.src = next;
            }
        },
        unmount(root: ShadowRoot): void {
            root.replaceChildren();
        },
    };
}
