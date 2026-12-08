// Entry of the frame page. github.com may load it in a frame; it can only name an owner.
import { render } from "preact";
import componentsCss from "@raiden/design-system/components.css";
import tokensCss from "@raiden/design-system/tokens.css";
import { addressStore } from "./addresses.ts";
import { builtInAddresses } from "./built-in.ts";
import frameCss from "./frame.css";
import { FramePage } from "./frame-page.tsx";
import { settingsUrl } from "./toolbar.ts";

const root: HTMLElement = document.getElementById("root")!;
const store = addressStore(chrome.storage!.local, chrome.storage!.onChanged);
const connect = (owner: string): void => {
    void chrome.tabs.create({ url: settingsUrl(chrome.runtime.getURL("settings.html"), owner) });
};

// The prompt follows the theme in the fragment, and the system preference when it names none.
const dark: MediaQueryList = window.matchMedia("(prefers-color-scheme: dark)");
function theme(): void {
    const named: string | null = new URLSearchParams(location.hash.slice(1)).get("theme");
    const resolved: string = named === "light" || named === "dark" ? named : dark.matches ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", resolved);
}

const style: HTMLStyleElement = document.createElement("style");
style.textContent = `${tokensCss}\n${componentsCss}\n${frameCss}`;
document.head.append(style);
root.className = "rd-root";

const draw = (): void => {
    theme();
    render(<FramePage store={store} builtIn={builtInAddresses} hash={location.hash} connect={connect} />, root);
};
window.addEventListener("hashchange", draw);
dark.addEventListener("change", draw);
draw();
