// The Grooming side-sheet layout, shared by the single-repository page and All Projects (epic #312).
// From 760 pixels of window width up, the side sheet is a fixed-width panel right of the bands. Below
// that it is a drawer along the window's bottom. It scrolls on its own. This file owns that layout,
// the sheet's width limits and the Issue View column. It owns no drag or drop: a page that accepts
// drops passes its handlers in.
import type { ComponentChildren, VNode } from "preact";
import { useLayoutEffect, useEffect, useRef, useState } from "preact/hooks";
import type { Ref, RefObject } from "preact";
import { Divider } from "./grooming.tsx";
import { columnMax, fitIssueWidth, isColumn, useIssueLayout } from "./issuesheet.tsx";

// Below this window width the two columns stack (D11). From it up, they also stack when the width
// beside the side sheet is under it (D3, G18).
export const STACK_BELOW: number = 760;
export const DIVIDER_W: number = 16;
export const DEFAULT_SHEET_WIDTH: number = 320;
export const MIN_SHEET_WIDTH: number = 240;
export const MIN_BAND_AREA: number = 360;
const FALLBACK_SHEET_MAX: number = 720;

export interface SheetLayout {
    bodyRef: RefObject<HTMLDivElement | null>;
    // The body's measured width, 0 until measured.
    bodyWidth: number;
    // Below 760 pixels the sheet is a drawer.
    drawer: boolean;
    sheetWidth: number;
    sheetMax: number;
    asColumn: boolean;
    issueOpen: boolean;
    issueMax: number;
    issueWidth: number;
    // The Issue View sheet's host and render hook, as useIssueLayout gives it.
    issue: ReturnType<typeof useIssueLayout>;
}

// Measures the body and works out the sheet's width, the drawer switch and the Issue View column.
// `stored` is the lead's saved sheet width.
export function useSheetLayout(stored: number | undefined): SheetLayout {
    const bodyRef = useRef<HTMLDivElement>(null);
    const [bodyWidth, setBodyWidth] = useState<number>(0);
    const [drawer, setDrawer] = useState<boolean>(window.innerWidth < STACK_BELOW);
    useEffect(() => {
        const measure = (): void => {
            setBodyWidth(bodyRef.current?.getBoundingClientRect().width ?? 0);
            setDrawer(window.innerWidth < STACK_BELOW);
        };
        measure();
        window.addEventListener("resize", measure);
        const observer: ResizeObserver | null = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
        if (observer && bodyRef.current) {
            observer.observe(bodyRef.current);
        }
        return () => {
            window.removeEventListener("resize", measure);
            observer?.disconnect();
        };
    }, []);
    const sheetMax: number = bodyWidth > 0 ? Math.max(MIN_SHEET_WIDTH, bodyWidth - MIN_BAND_AREA - DIVIDER_W) : FALLBACK_SHEET_MAX;
    const sheetWidth: number = Math.min(sheetMax, Math.max(MIN_SHEET_WIDTH, stored ?? DEFAULT_SHEET_WIDTH));
    // Epic #229: with the room, the Issue View sheet is a fourth grid track right of the side sheet.
    const issue = useIssueLayout();
    const issueOpen: boolean = issue?.open === true;
    const asColumn: boolean = !drawer && isColumn(bodyWidth, sheetWidth);
    const issueMax: number = columnMax(bodyWidth, sheetWidth);
    const setHosted = issue?.host;
    useLayoutEffect(() => {
        setHosted?.(true);
        return () => setHosted?.(false);
    }, [setHosted]);
    return { bodyRef, bodyWidth, drawer, sheetWidth, sheetMax, asColumn, issueOpen, issueMax, issueWidth: fitIssueWidth(issue?.width, issueMax), issue };
}

interface SideSheetProps {
    children: ComponentChildren;
    // Below 760 pixels the sheet sits below the bands.
    drawer: boolean;
    // True while an accepted drag is over the sheet.
    over?: boolean;
    // The sheet's drag handlers, when the page accepts drops.
    handlers?: Record<string, ((e: DragEvent) => void) | undefined>;
    title?: string;
    subtitle?: string;
    label?: string;
    // The divider's accessible name.
    dividerLabel?: string;
    // A link at the end of the header, such as New initiative.
    action?: VNode | null;
}

// The side sheet (story #137, D1, D2): the pane, its header and its rows. Its pane scrolls on its
// own and stays in view: sticky below the host's header in the panel, fixed to the window's bottom in
// the drawer. The switch only changes classes, so the pane, its rows and its scroll position stay
// (D4, G20, G34).
export function SideSheet({ children, drawer, over, handlers, title = "Unplanned", subtitle = "Issues with no sprint", label = "Unplanned issues", action }: SideSheetProps): VNode {
    return (
        <aside class={`rd-sheet${drawer ? " rd-sheet--drawer" : ""}${over ? " is-over" : ""}`} data-band="none" aria-label={label} {...handlers}>
            <div class="rd-sheet__pane">
                <header class="rd-sheet__head">
                    <h2 class="rd-text-axis rd-sheet__title">{title}</h2>
                    <span class="rd-sheet__sub rd-text-small">{subtitle}</span>
                    {action}
                </header>
                <div class="rd-sheet__rows">{children}</div>
            </div>
        </aside>
    );
}

interface SideSheetLayoutProps extends Omit<SideSheetProps, "children" | "drawer"> {
    layout: SheetLayout;
    // The bands, in the left pane that scrolls.
    bands: ComponentChildren;
    // The sheet's rows. The sheet shows only when `showSheet` is true.
    sheet: ComponentChildren;
    showSheet: boolean;
    scrollRef?: Ref<HTMLDivElement>;
    onSheetWidth?: (value: number, final: boolean) => void;
}

// The body of the Grooming tab: the scrolling band area, the divider, the side sheet and the Issue
// View column.
export function SideSheetLayout({ layout, bands, sheet, showSheet, scrollRef, onSheetWidth, dividerLabel = "Resize unplanned issues", ...sideSheet }: SideSheetLayoutProps): VNode {
    const { drawer, asColumn, issueOpen, issue, issueMax } = layout;
    return (
        <div
            class={`rd-groom__body${drawer ? " rd-groom__body--drawer" : ""}${asColumn && issueOpen ? " rd-groom__body--issue" : ""}`}
            ref={layout.bodyRef}
            style={drawer ? undefined : { "--rd-sheet-w": `${layout.sheetWidth}px`, "--rd-issue-w": `${layout.issueWidth}px` }}
        >
            <div class="rd-bands-scroll" ref={scrollRef}>
                {bands}
            </div>
            {showSheet && !drawer && (
                <Divider
                    width={layout.sheetWidth}
                    min={MIN_SHEET_WIDTH}
                    max={layout.sheetMax}
                    side="right"
                    defaultWidth={DEFAULT_SHEET_WIDTH}
                    label={dividerLabel}
                    onChange={(value: number, final: boolean) => onSheetWidth?.(value, final)}
                />
            )}
            {showSheet && (
                <SideSheet drawer={drawer} {...sideSheet}>
                    {sheet}
                </SideSheet>
            )}
            {issue?.sheet(asColumn ? { max: issueMax } : null) ?? null}
        </div>
    );
}
