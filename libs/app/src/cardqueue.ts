// One write queue per sprint card, shared by the sprint goal and the objectives (epic #263, D6, G24).
// Tasks run one at a time, in the order the editor made them. A task that fails stops the queue: later
// tasks wait until `retry`, which runs the failed task again and then the rest in order.

// Runs one write. Resolves true when it was saved, false when it failed. It reports its own result.
export type CardTask = () => Promise<boolean>;

export class CardQueue {
    private tasks: CardTask[] = [];
    private busy: boolean = false;
    private stopped: boolean = false;

    push(task: CardTask): void {
        this.tasks.push(task);
        void this.pump();
    }

    retry(): void {
        this.stopped = false;
        void this.pump();
    }

    private async pump(): Promise<void> {
        if (this.busy || this.stopped) {
            return;
        }
        const task: CardTask | undefined = this.tasks[0];
        if (task === undefined) {
            return;
        }
        this.busy = true;
        let ok: boolean;
        try {
            ok = await task();
        } catch {
            ok = false;
        }
        this.busy = false;
        if (ok) {
            this.tasks.shift();
        } else {
            this.stopped = true;
        }
        void this.pump();
    }
}
