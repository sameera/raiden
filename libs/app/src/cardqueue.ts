// One queue of saves per sprint card, shared by the sprint goal and the objectives (epic #263,
// D6, G24). At most one save is in flight. A save that fails stops the queue: the card's later
// changes wait until Try again sends the failed save again, then the rest in order.

export interface CardJob {
    // A later job with the same key replaces one that has not started. The goal uses it, because
    // only its last text matters.
    key?: string;
    // Runs the save and answers whether it was stored.
    run(): Promise<boolean>;
}

export class CardQueue {
    private waiting: CardJob[] = [];
    private current: CardJob | null = null;
    private stopped: boolean = false;

    push(job: CardJob): void {
        if (job.key !== undefined) {
            this.waiting = this.waiting.filter((j: CardJob) => j.key !== job.key);
        }
        this.waiting.push(job);
        this.pump();
    }

    // Try again: lets the stopped queue send its failed save again.
    resume(): void {
        this.stopped = false;
        this.pump();
    }

    private pump(): void {
        if (this.current !== null || this.stopped) {
            return;
        }
        const job: CardJob | undefined = this.waiting.shift();
        if (job === undefined) {
            return;
        }
        this.current = job;
        void job.run().then(
            (ok: boolean) => this.finish(job, ok),
            () => this.finish(job, false),
        );
    }

    private finish(job: CardJob, ok: boolean): void {
        this.current = null;
        if (!ok) {
            // The failed save goes back first, unless a newer save of the same key replaced it.
            if (job.key === undefined || !this.waiting.some((j: CardJob) => j.key === job.key)) {
                this.waiting.unshift(job);
            }
            this.stopped = true;
            return;
        }
        this.pump();
    }
}
