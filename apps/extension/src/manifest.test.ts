import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const manifest = JSON.parse(readFileSync(new URL("../manifest.json", import.meta.url), "utf8")) as {
    options_page?: string;
    action?: { default_popup?: string };
    permissions: string[];
    host_permissions?: string[];
    optional_host_permissions?: string[];
    web_accessible_resources: { resources: string[] }[];
};

describe("manifest", () => {
    it("registers the settings page as the options page", () => {
        expect(manifest.options_page).toBe("settings.html");
    });
    it("has a toolbar action with no popup, so a click reaches the worker (G16)", () => {
        expect(manifest.action).toBeDefined();
        expect(manifest.action!.default_popup).toBeUndefined();
    });
    it("keeps the settings page out of the pages github.com may load (G13)", () => {
        const exposed: string[] = manifest.web_accessible_resources.flatMap((entry) => entry.resources);
        expect(exposed).not.toContain("settings.html");
        expect(exposed).not.toContain("settings.js");
    });
    it("lets github.com load the frame page and nothing that mounts the app (D8)", () => {
        const entries = manifest.web_accessible_resources as unknown as { resources: string[]; matches: string[] }[];
        expect(entries.flatMap((e) => e.resources).sort()).toEqual(["frame.html", "frame.js", "raiden-16x.svg"]);
        expect(entries.flatMap((e) => e.matches)).toEqual(["https://github.com/*"]);
    });
    it("adds no permission for the saved addresses", () => {
        expect(manifest.permissions).toEqual(["storage"]);
    });
    it("adds no permission and no host access for the issue sheet (219:G15)", () => {
        expect(manifest.permissions).toEqual(["storage"]);
        expect(manifest.host_permissions).toBeUndefined();
        expect(manifest.optional_host_permissions).toBeUndefined();
    });
});
