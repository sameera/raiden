// Entry of the frame page. github.com may load it in a frame; it can only name an owner.
import { render } from "preact";
import { addressStore } from "./addresses.ts";
import { FramePage } from "./frame-page.tsx";

const root: HTMLElement = document.getElementById("root")!;
const store = addressStore(chrome.storage!.local);
const draw = (): void => render(<FramePage store={store} hash={location.hash} />, root);
window.addEventListener("hashchange", draw);
draw();
