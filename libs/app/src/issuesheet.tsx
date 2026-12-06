import { createContext } from "preact";
import type { ComponentChildren, VNode } from "preact";
import { useContext, useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { GitHubFailureKind, GitHubResult } from "@raiden/shared";
import { cleanBody } from "./cleanbody.ts";
import { useGateway, type GitHubGateway } from "./gateway.ts";
import { useRepo } from "./repo.tsx";

// The issue the sheet is opened for: its repository ("owner/name"), its number, the title Raiden
// already shows and the address of its GitHub page (story #220, D1, D3).
export interface SheetTarget {
    repo: string;
    num: number;
    title: string;
    href: string;
}

export interface IssueSheetApi {
    open(target: SheetTarget, opener: HTMLElement): void;
}

const IssueSheetContext = createContext<IssueSheetApi | undefined>(undefined);

// Set when the page can read GitHub. Without it an issue reference is only a link.
export function useIssueSheet(): IssueSheetApi | undefined {
    return useContext(IssueSheetContext);
}

const REPO_NAME: RegExp = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

const REASONS: Record<GitHubFailureKind, string> = {
    "sign-in-needed": "Your sign-in has ended. Sign in again to read it.",
    permission: "You may not have permission to read it, or Raiden cannot access its repository.",
    network: "The network request failed.",
    "rate-limit": "GitHub's rate limit was reached. Try again later.",
    other: "GitHub did not return the issue.",
};

interface IssueRead {
    title: string;
    state: string;
    reason: string | null;
    html: string;
}

function readIssue(result: GitHubResult): IssueRead | null {
    if (!result.ok || typeof result.body !== "object" || result.body === null) {
        return null;
    }
    const b = result.body as { title?: unknown; state?: unknown; state_reason?: unknown; body_html?: unknown };
    if (typeof b.title !== "string" || typeof b.state !== "string") {
        return null;
    }
    return {
        title: b.title,
        state: b.state,
        reason: typeof b.state_reason === "string" ? b.state_reason : null,
        html: typeof b.body_html === "string" ? b.body_html : "",
    };
}

function stateText(read: IssueRead): string {
    if (read.state !== "closed") {
        return "Open";
    }
    return read.reason === "not_planned" ? "Closed as not planned" : read.reason === "duplicate" ? "Closed as duplicate" : "Closed";
}

type Load = { status: "loading" } | { status: "failed"; message: string } | { status: "done"; read: IssueRead };

// The cleaned body, inserted as nodes Raiden made, never as the markup the body wrote (D4).
function Body({ html }: { html: string }): VNode {
    const host = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const el: HTMLDivElement | null = host.current;
        if (el) {
            el.replaceChildren(cleanBody(html, el.ownerDocument));
        }
    }, [html]);
    return <div class="rd-issue-sheet__body" ref={host} />;
}

interface Shown {
    target: SheetTarget;
    opener: HTMLElement;
}

interface Slot {
    left: number;
    top: number;
    width: number;
    height: number;
}

// Below this window width the issue sheet covers the window.
const WIDE_MIN: number = 760;

function measureSlot(): Slot | null {
    const side: HTMLElement | null = document.querySelector<HTMLElement>(".rd-sheet:not(.rd-sheet--drawer)");
    if (!side || window.innerWidth < WIDE_MIN) {
        return null;
    }
    const r: DOMRect = side.getBoundingClientRect();
    return r.width > 0 ? { left: r.left, top: r.top, width: r.width, height: r.height } : null;
}

// At wide widths the issue sheet takes the unplanned side sheet's place (D5): its column and the
// width the lead set with the divider. Followed on window resize and on the side sheet's resize.
function useSideSheetSlot(): Slot | null {
    const [slot, setSlot] = useState<Slot | null>(measureSlot);
    useEffect(() => {
        const update = (): void => setSlot(measureSlot());
        window.addEventListener("resize", update);
        const side: HTMLElement | null = document.querySelector<HTMLElement>(".rd-sheet");
        const observer: ResizeObserver | null = side && typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
        if (side) {
            observer?.observe(side);
        }
        return () => {
            window.removeEventListener("resize", update);
            observer?.disconnect();
        };
    }, []);
    return slot;
}

// The read-only issue sheet (story #220, D5): a non-modal panel on the right over Grooming. It
// shows the number and title at once, reads the issue fresh each time it opens, and applies only
// the answer for the issue shown now (G12).
function IssueSheet({ shown, gateway, onClose }: { shown: Shown; gateway: GitHubGateway; onClose: () => void }): VNode {
    const { target } = shown;
    const current = useRepo();
    const [load, setLoad] = useState<Load>({ status: "loading" });
    const panel = useRef<HTMLElement>(null);
    const slot: Slot | null = useSideSheetSlot();
    useEffect(() => {
        let live: boolean = true;
        setLoad({ status: "loading" });
        if (!REPO_NAME.test(target.repo)) {
            setLoad({ status: "failed", message: REASONS.other });
            return;
        }
        gateway.request({ path: `/repos/${target.repo}/issues/${target.num}`, accept: "html" }).then(
            (result: GitHubResult) => {
                if (!live) {
                    return;
                }
                const read: IssueRead | null = readIssue(result);
                setLoad(read ? { status: "done", read } : { status: "failed", message: result.ok ? REASONS.other : REASONS[result.kind] });
            },
            () => live && setLoad({ status: "failed", message: REASONS.network }),
        );
        return () => {
            live = false;
        };
    }, [shown, gateway]);
    useEffect(() => {
        panel.current?.focus();
    }, []);
    useEffect(() => {
        const onKey = (e: KeyboardEvent): void => {
            if (e.key === "Escape" && !e.defaultPrevented) {
                onClose();
            }
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [onClose]);
    const sameRepo: boolean = current !== null && target.repo.toLowerCase() === `${current.owner}/${current.name}`.toLowerCase();
    const ref: string = sameRepo ? `#${target.num}` : `${target.repo}#${target.num}`;
    const title: string = load.status === "done" ? load.read.title : target.title;
    return (
        <aside
            class={`rd-issue-sheet${slot ? " rd-issue-sheet--slotted" : ""}`}
            aria-label="Issue"
            tabIndex={-1}
            ref={panel}
            style={slot ? { left: `${slot.left}px`, top: `${slot.top}px`, width: `${slot.width}px`, height: `${slot.height}px` } : undefined}
        >
            <header class="rd-issue-sheet__head">
                <span class="rd-issue-sheet__num rd-text-small">{ref}</span>
                <h2 class="rd-issue-sheet__title">{title}</h2>
                {load.status === "done" && <span class="rd-pill rd-issue-sheet__state">{stateText(load.read)}</span>}
                <button type="button" class="rd-btn rd-btn--sm rd-issue-sheet__close" aria-label="Close issue" onClick={onClose}>
                    Close
                </button>
            </header>
            <div class="rd-issue-sheet__content">
                {load.status === "loading" && (
                    <p class="rd-issue-sheet__status rd-text-small" role="status">
                        Loading the issue.
                    </p>
                )}
                {load.status === "failed" && (
                    <p class="rd-issue-sheet__status" role="alert">
                        This issue could not be loaded. {load.message}
                    </p>
                )}
                {load.status === "done" && (load.read.html.trim() === "" ? <p class="rd-issue-sheet__status rd-text-small">No description provided.</p> : <Body html={load.read.html} />)}
                <p class="rd-issue-sheet__github rd-text-small">
                    <a href={target.href} target="_blank" rel="noopener noreferrer">
                        Open on GitHub
                    </a>
                </p>
            </div>
        </aside>
    );
}

// Holds the one open issue sheet and gives issue references the way to open it. With no gateway the
// page cannot read GitHub, so references stay plain links.
export function IssueSheetProvider({ children }: { children: ComponentChildren }): VNode {
    const gateway: GitHubGateway | undefined = useGateway();
    const [shown, setShown] = useState<Shown | null>(null);
    const api = useMemo<IssueSheetApi | undefined>(
        () => (gateway ? { open: (target: SheetTarget, opener: HTMLElement) => setShown({ target, opener }) } : undefined),
        [gateway],
    );
    const shownRef = useRef<Shown | null>(null);
    shownRef.current = shown;
    const close = useMemo(
        () => (): void => {
            const opener: HTMLElement | undefined = shownRef.current?.opener;
            setShown(null);
            if (opener?.isConnected) {
                opener.focus();
            }
        },
        [],
    );
    return (
        <IssueSheetContext.Provider value={api}>
            {children}
            {shown && gateway && <IssueSheet shown={shown} gateway={gateway} onClose={close} />}
        </IssueSheetContext.Provider>
    );
}
