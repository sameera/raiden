// Entry of the extension's background service worker. It signs in to nothing and holds no token.
import { closeStorageToContentScripts } from "./access.ts";
import { openSettingsOnClick } from "./toolbar.ts";

// Saved addresses stay out of github.com's reach: close storage on every start-up and on install (R1).
const closeStorage = (): Promise<boolean> => closeStorageToContentScripts(chrome.storage?.local);
void closeStorage();
chrome.runtime.onInstalled.addListener(() => void closeStorage());
chrome.runtime.onStartup.addListener(() => void closeStorage());

// The toolbar icon opens the settings page on any page (#169 D6, G16).
openSettingsOnClick(chrome.action, chrome.runtime);
