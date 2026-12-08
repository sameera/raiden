// Entry of the settings page. It is an extension page, so github.com can neither load nor frame it.
import { render } from "preact";
import componentsCss from "@raiden/design-system/components.css";
import tokensCss from "@raiden/design-system/tokens.css";
import settingsCss from "./settings.css";
import { addressStore } from "./addresses.ts";
import { builtInAddresses } from "./built-in.ts";
import { SettingsPage, ownerHint } from "./settings-page.tsx";

const dark: MediaQueryList = window.matchMedia("(prefers-color-scheme: dark)");
const root: HTMLElement = document.getElementById("root")!;
const setTheme = (): void => document.documentElement.setAttribute("data-theme", dark.matches ? "dark" : "light");
setTheme();
dark.addEventListener("change", setTheme);

const style: HTMLStyleElement = document.createElement("style");
style.textContent = `${tokensCss}\n${componentsCss}\n${settingsCss}`;
document.head.append(style);
root.className = "rd-root";

render(
    <SettingsPage store={addressStore(chrome.storage!.local)} builtIn={builtInAddresses} owner={ownerHint(location.search)} />,
    root,
);
