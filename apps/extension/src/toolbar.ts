// Clicking the toolbar icon opens the settings page, with no owner filled in (#169 D6, G16). The
// action has no popup, so the click reaches this listener on any page.
export function openSettingsOnClick(
    action: { onClicked: { addListener(listener: () => void): void } },
    runtime: { openOptionsPage(): Promise<void> },
): void {
    action.onClicked.addListener(() => void runtime.openOptionsPage());
}

// The settings page with the owner filled in. The hint only fills the form; nothing is saved
// until the person presses Save (G14).
export function settingsUrl(base: string, owner: string): string {
    return `${base}?owner=${encodeURIComponent(owner)}`;
}
