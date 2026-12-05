// D1: the web view is framed only when it is not the top-level page. The address never decides.
export function isFramed(win: { top: unknown }, self: unknown = win): boolean {
    try {
        return win.top !== self;
    } catch {
        // A top window that cannot be compared still means a frame.
        return true;
    }
}
