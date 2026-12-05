// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { frameRuntime } from "./frame-runtime.ts";

const PAGE: string = "chrome-extension://abc/frame.html";

function root(): ShadowRoot {
    const host: HTMLElement = document.createElement("div");
    document.body.append(host);
    return host.attachShadow({ mode: "open" });
}
const frame = (r: ShadowRoot): HTMLIFrameElement => r.querySelector("iframe")!;

describe("frame runtime", () => {
    it("frames the extension page with only the repository and the theme in the fragment", () => {
        const r: ShadowRoot = root();
        frameRuntime(PAGE).mount(r, "https://github.com/acme/widgets", "dark");
        expect(frame(r).src).toBe(`${PAGE}#repo=acme/widgets&theme=dark`);
    });
    it("never names a web view address (G12)", () => {
        const r: ShadowRoot = root();
        frameRuntime(PAGE).mount(r, "https://github.com/acme/widgets", "light");
        expect(new URL(frame(r).src).search).toBe("");
        expect(frame(r).src.startsWith(PAGE)).toBe(true);
    });
    it("rewrites only the fragment when the repository or the theme changes, on the same frame", () => {
        const r: ShadowRoot = root();
        const runtime = frameRuntime(PAGE);
        runtime.mount(r, "https://github.com/acme/widgets", "light");
        const first: HTMLIFrameElement = frame(r);
        runtime.update(r, "https://github.com/acme/other", "light");
        runtime.update(r, "https://github.com/acme/other", "dark");
        expect(frame(r)).toBe(first);
        expect(first.src).toBe(`${PAGE}#repo=acme/other&theme=dark`);
    });
    it("removes the frame on unmount", () => {
        const r: ShadowRoot = root();
        const runtime = frameRuntime(PAGE);
        runtime.mount(r, "https://github.com/acme/widgets", "light");
        runtime.unmount(r);
        expect(r.querySelector("iframe")).toBeNull();
    });
    it("sizes the frame from where the page starts, and again on resize", () => {
        const r: ShadowRoot = root();
        let top: number = 112.4;
        r.host.getBoundingClientRect = () => ({ top }) as DOMRect;
        frameRuntime(PAGE).mount(r, "https://github.com/acme/widgets", "light");
        expect(frame(r).style.getPropertyValue("--raiden-top")).toBe("112px");
        top = 160;
        window.dispatchEvent(new Event("resize"));
        expect(frame(r).style.getPropertyValue("--raiden-top")).toBe("160px");
    });
});
