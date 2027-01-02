// The turns the All Projects sections of Active Sprint take to read their updates and pull requests
// (epic #458, story #460, D5): at most `limit` sections read at once, in the order they first ask.
// A section keeps one turn for all its reads, and a Try again takes its turn like any other read.

// Runs the read now or once the section's turn comes.
export type Turn = (read: () => Promise<void>) => void;
export type TurnOf = (section: string) => Turn;

export function sectionTurns(limit: number): TurnOf {
    // The number of reads in flight for each section that has its turn.
    const running: Map<string, number> = new Map();
    let waiting: { section: string; read: () => Promise<void> }[] = [];
    const free = (section: string): boolean => running.has(section) || running.size < limit;
    const start = (section: string, read: () => Promise<void>): void => {
        running.set(section, (running.get(section) ?? 0) + 1);
        const done = (): void => {
            const left: number = running.get(section)! - 1;
            if (left > 0) {
                running.set(section, left);
                return;
            }
            running.delete(section);
            waiting = waiting.filter((next) => {
                if (!free(next.section)) {
                    return true;
                }
                start(next.section, next.read);
                return false;
            });
        };
        void read().then(done, done);
    };
    return (section: string): Turn =>
        (read) => {
            if (free(section)) {
                start(section, read);
            } else {
                waiting.push({ section, read });
            }
        };
}
