import { describe, expect, it, vi } from "vitest";
import { openSettingsOnClick, settingsUrl } from "./toolbar.ts";

describe("toolbar icon", () => {
    it("opens the settings page when clicked, on any page", () => {
        let click: () => void = () => undefined;
        const openOptionsPage = vi.fn(async () => undefined);
        openSettingsOnClick({ onClicked: { addListener: (l) => void (click = l) } }, { openOptionsPage });
        expect(openOptionsPage).not.toHaveBeenCalled();
        click();
        expect(openOptionsPage).toHaveBeenCalledOnce();
    });
});

describe("settings address with an owner", () => {
    it("puts the owner in the address, and nothing else", () => {
        expect(settingsUrl("chrome-extension://abc/settings.html", "acme")).toBe("chrome-extension://abc/settings.html?owner=acme");
        expect(settingsUrl("chrome-extension://abc/settings.html", "a&b#c")).toBe(
            "chrome-extension://abc/settings.html?owner=a%26b%23c",
        );
    });
});
