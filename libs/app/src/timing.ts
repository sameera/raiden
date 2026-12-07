// Load timing for Grooming, for measuring where a page load spends its time. Off by default.
// Turn it on in the page's console with `localStorage.setItem("raiden.timing", "1")` and reload;
// each load then logs one line per step with console.info, and adds marks and measures named
// "raiden …" to the Performance panel's Timings track. "deep" also turns it on, and makes the
// backlog search read the full ancestor chain inline, the way it did before, for comparison.
export type TimingMode = "off" | "on" | "deep";

export function timingMode(): TimingMode {
    let value: string | null = null;
    try {
        value = globalThis.localStorage?.getItem("raiden.timing") ?? null;
    } catch {
        return "off";
    }
    return value === "deep" ? "deep" : value === "1" ? "on" : "off";
}

// Milliseconds since the page's navigation started.
export function now(): number {
    return globalThis.performance?.now() ?? Date.now();
}

export function logTiming(step: string, data: Record<string, unknown>): void {
    if (timingMode() !== "off") {
        console.info(`[raiden timing] ${step}`, data);
    }
}

function measure(name: string, start: number, end: number): void {
    try {
        globalThis.performance?.measure(`raiden ${name}`, { start, end });
    } catch {
        // A browser without measure options shows no bar. The console line still has the numbers.
    }
}

function mark(name: string): void {
    try {
        globalThis.performance?.mark(`raiden ${name}`);
    } catch {
        // As above.
    }
}

// Starts a timed step. The returned function ends it, adds its bar to the Timings track when
// timing is on, and returns its length in whole milliseconds.
export function span(name: string): () => number {
    const on: boolean = timingMode() !== "off";
    const start: number = now();
    return (): number => {
        const end: number = now();
        if (on) {
            measure(name, start, end);
        }
        return Math.round(end - start);
    };
}

let appStart: number | null = null;
let loadStart: number | null = null;

// The app began mounting.
export function appStarted(): void {
    appStart = now();
    if (timingMode() !== "off") {
        mark("app start");
    }
}

// A Grooming load began: both its reads start now.
export function loadStarted(): void {
    loadStart = now();
    if (timingMode() !== "off") {
        mark("load start");
    }
}

// The page has drawn the outcome of the load that began last: the bands, or the failure. Logs
// once per load, with the time from navigation, from app start and from load start. `cached` says
// that the page showed the last finished load first, so this is when the refresh finished.
export function loadShown(ok: boolean, cached: boolean = false): void {
    if (loadStart === null) {
        return;
    }
    const at: number = now();
    const started: number = loadStart;
    loadStart = null;
    if (timingMode() === "off") {
        return;
    }
    const step: string = ok ? "bands ready" : "load failure shown";
    measure(`${step} (from navigation)`, 0, at);
    measure(`${step} (from load start)`, started, at);
    logTiming(step, {
        fromNavigationMs: Math.round(at),
        fromAppStartMs: appStart === null ? null : Math.round(at - appStart),
        fromLoadStartMs: Math.round(at - started),
        appStartMs: appStart === null ? null : Math.round(appStart),
        loadStartMs: Math.round(started),
        fromCache: cached,
    });
}
