// An objective's one-line field with the @ menu inside it (epic #265, story #282, D11). Focus stays in
// the field. The menu is the design system's Mention part.
import type { VNode } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { PeopleCopy, PeopleEntry } from "./peoplecopy.ts";
import { insertPick, menuEntries, menuFooter, menuLeft, triggerAt, type Trigger } from "./ownermenu.ts";

// What the card knows about the list: a copy when it holds one, and whether a read is running or failed.
export interface PeopleSource {
    copy: PeopleCopy | null;
    state: "idle" | "loading" | "failed";
    // Asks for the list; called each time the menu opens.
    open(): void;
    // The entries, read now when no copy has been read yet. A saved @name is matched against them.
    ensure(): Promise<PeopleEntry[]>;
}

export interface OwnerFieldProps {
    value: string;
    onValue(value: string): void;
    // The field lost focus or Enter was pressed with no menu open. `picked` is the entry the lead picked
    // from the menu, when its token is still in the text.
    onCommit(value: string, picked: PeopleEntry | null): void;
    onKeyDown?(e: KeyboardEvent): void;
    // The handle of the owner token the field showed before, so a pick replaces it (G21).
    previous?: string;
    // Without a source the field offers no menu.
    source?: PeopleSource;
    inputRef?: { current: HTMLInputElement | null };
    fieldId: string;
    "data-objective"?: string;
    "aria-label": string;
    placeholder?: string;
    maxLength: number;
    now?: () => number;
}

const MAX_SHOWN: number = 100;

export function OwnerField(props: OwnerFieldProps): VNode {
    const { value, source } = props;
    const [trigger, setTrigger] = useState<Trigger | null>(null);
    const [active, setActive] = useState<number>(0);
    const picked = useRef<PeopleEntry | null>(null);
    const caretTo = useRef<number | null>(null);
    const own = useRef<HTMLInputElement | null>(null);
    const input = props.inputRef ?? own;
    const wrap = useRef<HTMLDivElement>(null);
    const mirror = useRef<HTMLSpanElement>(null);
    const menu = useRef<HTMLDivElement>(null);
    const [left, setLeft] = useState<number>(0);

    useEffect(() => {
        if (caretTo.current !== null && input.current) {
            input.current.setSelectionRange(caretTo.current, caretTo.current);
            caretTo.current = null;
        }
    });

    const entries: PeopleEntry[] = trigger && source?.copy ? menuEntries(source.copy.entries, trigger.query).slice(0, MAX_SHOWN) : [];
    const open: boolean = trigger !== null && source !== undefined;
    const shown: number = Math.min(active, Math.max(0, entries.length - 1));

    // The menu opens under the cursor (D11): a hidden copy of the text before the @, in the field's
    // font, gives the @'s place in the field.
    useLayoutEffect(() => {
        const el = input.current;
        if (!open || !el || !mirror.current || !wrap.current || !menu.current) {
            return;
        }
        const style: CSSStyleDeclaration = getComputedStyle(el);
        mirror.current.style.font = style.font;
        mirror.current.style.letterSpacing = style.letterSpacing;
        const px = (v: string): number => Number.parseFloat(v) || 0;
        const caret: number = el.offsetLeft + px(style.borderLeftWidth) + px(style.paddingLeft) + mirror.current.offsetWidth - el.scrollLeft;
        const next: number = menuLeft(caret, wrap.current.clientWidth, menu.current.offsetWidth);
        if (next !== left) {
            setLeft(next);
        }
    });

    const watch = (el: HTMLInputElement): void => {
        const next: Trigger | null = source ? triggerAt(el.value, el.selectionStart ?? el.value.length) : null;
        if (next !== null && trigger === null) {
            source?.open();
        }
        if (next === null || trigger === null || next.query !== trigger.query) {
            setActive(0);
        }
        setTrigger(next);
    };

    const pick = (entry: PeopleEntry): void => {
        if (trigger === null) {
            return;
        }
        const previous: string | undefined = picked.current?.handle ?? props.previous;
        const out = insertPick(value, trigger, entry, previous);
        picked.current = entry;
        caretTo.current = out.caret;
        setTrigger(null);
        props.onValue(out.value);
    };

    const id: string = `rd-mention-${props.fieldId}`;
    const age: number = (props.now ?? Date.now)();
    return (
        <div class="rd-mention" ref={wrap}>
            <input
                ref={input}
                data-objective={props["data-objective"]}
                type="text"
                class="rd-input rd-input--inline rd-band__objective-field"
                maxLength={props.maxLength}
                placeholder={props.placeholder}
                aria-label={props["aria-label"]}
                role={source ? "combobox" : undefined}
                aria-autocomplete={source ? "list" : undefined}
                aria-expanded={source ? open : undefined}
                aria-controls={open ? id : undefined}
                aria-activedescendant={open && entries.length > 0 ? `${id}-${shown}` : undefined}
                value={value}
                onInput={(e) => {
                    const el = e.currentTarget as HTMLInputElement;
                    props.onValue(el.value);
                    watch(el);
                }}
                onClick={(e) => watch(e.currentTarget as HTMLInputElement)}
                onKeyDown={(e) => {
                    if (open && !e.altKey && !e.ctrlKey && !e.metaKey) {
                        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                            e.preventDefault();
                            e.stopPropagation();
                            if (entries.length > 0) {
                                setActive((shown + (e.key === "ArrowDown" ? 1 : entries.length - 1)) % entries.length);
                            }
                            return;
                        }
                        if ((e.key === "Enter" || e.key === "Tab") && entries.length > 0) {
                            e.preventDefault();
                            e.stopPropagation();
                            pick(entries[shown]!);
                            return;
                        }
                        if (e.key === "Escape") {
                            // The menu closes and the text stays exactly as typed (G16).
                            e.preventDefault();
                            e.stopPropagation();
                            setTrigger(null);
                            return;
                        }
                    }
                    props.onKeyDown?.(e);
                }}
                onBlur={(e) => {
                    setTrigger(null);
                    const entry: PeopleEntry | null = picked.current;
                    picked.current = null;
                    props.onCommit((e.currentTarget as HTMLInputElement).value, entry);
                }}
            />
            {open && (
                <span class="rd-mention__mirror" ref={mirror} aria-hidden="true">
                    {value.slice(0, trigger!.start)}
                </span>
            )}
            {open && (
                <div class="rd-mention__menu" ref={menu} style={{ "--rd-mention-x": `${left}px` }}>
                    {source!.copy === null ? (
                        <p class="rd-mention__status rd-text-small" role="status">
                            {source!.state === "failed" ? "The people and teams could not be read." : "Loading people and teams"}
                        </p>
                    ) : entries.length === 0 ? (
                        <p class="rd-mention__status rd-text-small" role="status">
                            No match
                        </p>
                    ) : (
                        <ul class="rd-mention__list" id={id} role="listbox" aria-label="People and teams">
                            {entries.map((e: PeopleEntry, i: number) => (
                                <li
                                    key={`${e.kind}-${e.id}`}
                                    id={`${id}-${i}`}
                                    role="option"
                                    aria-selected={false}
                                    class={`rd-mention__option rd-text-body${i === shown ? " rd-mention__option--active" : ""}`}
                                    onMouseDown={(ev) => {
                                        // A click must not take focus from the field.
                                        ev.preventDefault();
                                        pick(e);
                                    }}
                                >
                                    <span class="rd-mention__handle">{`@${e.handle}`}</span>
                                    {e.name !== "" && <span class="rd-mention__name">{e.name}</span>}
                                </li>
                            ))}
                        </ul>
                    )}
                    {source!.copy !== null && (
                        <p class="rd-mention__footer rd-text-small" data-mention-footer="">
                            {menuFooter(source!.copy.readAt, age, source!.copy.teamsMissing)}
                        </p>
                    )}
                </div>
            )}
        </div>
    );
}
