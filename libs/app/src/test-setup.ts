import { afterAll, beforeEach, vi } from "vitest";
import { clearGroomingCache } from "./groomingcache.ts";

// Preact runs effects after the next frame, with a 35 ms timer as fallback. Wait that timer out so
// it never fires after the test file's jsdom window is torn down.
afterAll(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

// Each test starts with no remembered Grooming load.
beforeEach(clearGroomingCache);

// Every test starts on a fixed day before any fixture sprint, so no fixture sprint has ended: an ended
// sprint's issues show in the carry-over band, not in the sprint's own band (epic #324, D1). A test
// that needs another day sets its own clock.
beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 7, 15, 12, 0, 0));
});

// jsdom has no active pointers, so its setPointerCapture throws for every synthetic pointer event.
// A test that checks capture sets its own stub on the element.
if (typeof Element !== "undefined") {
    Element.prototype.setPointerCapture = (): void => {};
    Element.prototype.releasePointerCapture = (): void => {};
}
