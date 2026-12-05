import { writeFragment, type RaidenRuntime, type Theme } from "@raiden/shared";

const STYLE: string =
    ":host{display:block}" +
    "iframe{display:block;width:100%;height:calc(100vh - var(--raiden-top,180px));min-height:480px;border:0;color-scheme:normal}";

// The frame fills the window below wherever GitHub's header and tabs end, which varies with the
// window width and with what GitHub shows there. Measured from the document top, so scrolling
// does not change it.
function fit(frame: HTMLIFrameElement, host: Element): void {
    const view: Window | null = frame.ownerDocument.defaultView;
    const top: number = Math.round(host.getBoundingClientRect().top + (view?.scrollY ?? 0));
    const next: string = `${top}px`;
    if (frame.style.getPropertyValue("--raiden-top") !== next) {
        frame.style.setProperty("--raiden-top", next);
    }
}

// The page host's runtime on github.com (#169 D1). It places a frame to the extension's frame page
// and gives it only the repository and the theme, in the address fragment. It reads and writes no
// extension storage and never names a web view address: the frame page chooses that from the owner.
// A repository or theme change rewrites only the fragment, so nothing reloads (D2).
export function frameRuntime(framePageUrl: string): RaidenRuntime {
    const address = (repoUrl: string, theme: Theme): string => `${framePageUrl}${writeFragment(repoUrl, theme)}`;
    const watchers: WeakMap<ShadowRoot, () => void> = new WeakMap();
    return {
        mount(root: ShadowRoot, repoUrl: string, theme: Theme): void {
            const doc: Document = root.ownerDocument;
            const style: HTMLStyleElement = doc.createElement("style");
            style.textContent = STYLE;
            const frame: HTMLIFrameElement = doc.createElement("iframe");
            frame.title = "Raiden";
            frame.src = address(repoUrl, theme);
            root.append(style, frame);
            const view: (Window & typeof globalThis) | null = doc.defaultView;
            const refit = (): void => fit(frame, root.host);
            refit();
            view?.addEventListener("resize", refit);
            // The header above can change height with no window resize.
            const observer: ResizeObserver | undefined = view?.ResizeObserver
                ? new view.ResizeObserver(refit)
                : undefined;
            observer?.observe(doc.body);
            watchers.set(root, () => {
                view?.removeEventListener("resize", refit);
                observer?.disconnect();
            });
        },
        update(root: ShadowRoot, repoUrl: string, theme: Theme): void {
            const frame: HTMLIFrameElement | null = root.querySelector("iframe");
            const next: string = address(repoUrl, theme);
            if (frame && frame.src !== next) {
                frame.src = next;
            }
        },
        unmount(root: ShadowRoot): void {
            watchers.get(root)?.();
            watchers.delete(root);
            root.replaceChildren();
        },
    };
}
