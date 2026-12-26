// @vitest-environment jsdom
import { expect, it, vi } from "vitest";

it("opens the current repository on the first Code-page click even before the next observer frame", async () => {
    vi.stubGlobal("chrome", { runtime: { getURL: (file: string) => `chrome-extension://abc/${file}` } });
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn() }));
    history.replaceState({}, "", "/sameera/raiden");
    document.body.innerHTML =
        '<nav aria-label="Repository"><ul><li><a data-tab-item="code" href="/sameera/raiden">' +
        '<span data-component="text">Code</span></a></li></ul></nav><main>Code</main>';
    await import("./content.ts");
    const tab: HTMLAnchorElement = document.querySelector("[data-raiden-tab] a")!;
    expect(tab.pathname).toBe("/sameera/raiden");

    history.replaceState({}, "", "/sameera/ripples");
    document.querySelector("a[data-tab-item=code]")!.setAttribute("href", location.pathname);
    const modified: MouseEvent = new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true });
    tab.addEventListener("click", (event: MouseEvent) => {
        expect(event.defaultPrevented).toBe(false);
        event.preventDefault();
    }, { once: true });
    tab.dispatchEvent(modified);
    expect(tab.pathname).toBe("/sameera/ripples");
    expect(location.search).toBe("");

    const click: MouseEvent = new MouseEvent("click", { bubbles: true, cancelable: true });
    tab.querySelector("span")!.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(location.pathname + location.search).toBe("/sameera/ripples?raiden=1");
    expect(tab.href).toBe(location.href);
    const frame: HTMLIFrameElement | null | undefined = document.querySelector("[data-raiden-host]")?.shadowRoot?.querySelector("iframe");
    expect(frame?.src).toContain("#repo=sameera/ripples&");
    const length: number = history.length;
    tab.click();
    expect(history.length).toBe(length);
    history.back();
    await vi.waitFor(() => expect(document.querySelector("[data-raiden-host]")).toBeNull());
    expect(document.querySelector("main")!.style.display).toBe("");

    // This time the URL changes first, and the Code link catches up after the click.
    history.replaceState({}, "", "/sameera/other");
    tab.click();
    expect(location.pathname + location.search).toBe("/sameera/other?raiden=1");
    expect(document.querySelector("[data-raiden-host]")).toBeNull();
    document.querySelector("a[data-tab-item=code]")!.setAttribute("href", "/sameera/other");
    await vi.waitFor(() => {
        const root = document.querySelector("[data-raiden-host]")?.shadowRoot;
        expect(root?.querySelector("iframe")?.src).toContain("#repo=sameera/other&");
    });
    vi.unstubAllGlobals();
});
