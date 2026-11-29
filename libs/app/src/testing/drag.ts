import { act } from "preact/test-utils";

// A DataTransfer as the browser gives it: the data set at dragstart, readable on drop.
export class Transfer {
    data: Map<string, string> = new Map();
    set: string[] = [];
    effectAllowed: string = "";
    dropEffect: string = "";
    constructor(init: Record<string, string> = {}) {
        for (const [k, v] of Object.entries(init)) {
            this.data.set(k, v);
        }
    }
    get types(): string[] {
        return [...this.data.keys()];
    }
    setData(type: string, value: string): void {
        this.set.push(type);
        this.data.set(type, value);
    }
    getData(type: string): string {
        return this.data.get(type) ?? "";
    }
}

// Fires a drag event carrying `dt`, with an optional pointer position.
export function fire(el: Element, type: string, dt: Transfer, at: { x?: number; y?: number } = {}): Event {
    const event: Event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, "dataTransfer", { value: dt });
    Object.defineProperty(event, "clientX", { value: at.x ?? 0 });
    Object.defineProperty(event, "clientY", { value: at.y ?? 0 });
    el.dispatchEvent(event);
    return event;
}

// A whole drag from one element onto a drop target, as the browser runs it.
export async function dragOnto(from: Element, onto: Element, settle: () => Promise<void>, at: { x?: number; y?: number } = {}): Promise<Transfer> {
    const dt = new Transfer();
    await act(async () => {
        fire(from, "dragstart", dt);
        fire(onto, "dragenter", dt, at);
        fire(onto, "dragover", dt, at);
        fire(onto, "drop", dt, at);
        fire(from, "dragend", dt);
    });
    await settle();
    return dt;
}
