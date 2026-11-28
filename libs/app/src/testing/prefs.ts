import { BAND_FILTERS } from "../mount.tsx";

// Stored preferences that turn both band filters off, for tests that expect every sprint band.
export function showAllBands(): Record<string, unknown> {
    return { [BAND_FILTERS]: { hideCompleted: false, hideEmpty: false } };
}
