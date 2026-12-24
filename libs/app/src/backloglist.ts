// The live backlog as a flat list. Each issue at the end of a chain is one item. Its ancestors
// show above it on a small header row. Items next to each other with the same parent share one
// header, so the header repeats when the lead moves an item away from its siblings.
import type { LiveIssue, TreeNode } from "./backlogload.ts";

// One item: the issue, and its ancestors from the top of the chain down to its parent.
export interface ListItem {
    issue: LiveIssue;
    chain: LiveIssue[];
    // Every parent in the drawn tree, including parents shown as rows in this band.
    parents: string[];
    // Rows above it in the same band: a band row under a band row is indented (D7).
    depth?: number;
}

// A band's items (D7): every issue in the band is a row, indented under a band row above it. An
// ancestor outside the band shows only as a crumb in the chain above its group.
export function flattenBand(tree: TreeNode[], inBand: (issue: LiveIssue) => boolean, chain: LiveIssue[] = [], depth: number = 0, parents: string[] = []): ListItem[] {
    const out: ListItem[] = [];
    for (const node of tree) {
        if (inBand(node.issue)) {
            out.push({ issue: node.issue, chain, depth, parents });
            out.push(...flattenBand(node.children, inBand, chain, depth + 1, [...parents, node.issue.id]));
        } else {
            out.push(...flattenBand(node.children, inBand, [...chain, node.issue], depth, [...parents, node.issue.id]));
        }
    }
    return out;
}

// A run of items with the same parent. `chain` is empty for items at the top.
export interface ListGroup {
    chain: LiveIssue[];
    items: ListItem[];
}

// The nearest ancestor of an item that is a row in the list, or null.
function rowParent(item: ListItem, ids: Set<string>): string | null {
    const rows: string[] = item.parents.filter((id) => ids.has(id));
    return rows[rows.length - 1] ?? null;
}

// Every row directly after its nearest parent row, with its descendants, so a row never shows under
// a row that is not its parent. Rows keep their order among their siblings.
function underParents(items: ListItem[]): ListItem[] {
    const ids: Set<string> = new Set(items.map((i) => i.issue.id));
    const kids: Map<string, ListItem[]> = new Map();
    const top: ListItem[] = [];
    for (const item of items) {
        const parent: string | null = rowParent(item, ids);
        if (parent === null) {
            top.push(item);
        } else {
            const siblings: ListItem[] | undefined = kids.get(parent);
            if (siblings) {
                siblings.push(item);
            } else {
                kids.set(parent, [item]);
            }
        }
    }
    const out: ListItem[] = [];
    const emit = (item: ListItem): void => {
        out.push(item);
        kids.get(item.issue.id)?.forEach(emit);
    };
    top.forEach(emit);
    return out;
}

// The items in the lead's order. Items the order does not name keep their tree order, after the
// named ones. A row that has a parent row always follows that parent, wherever the order puts it.
export function orderItems(items: ListItem[], order: string[] | null): ListItem[] {
    if (order === null) {
        return items;
    }
    const at: Map<string, number> = new Map(order.map((id, i) => [id, i]));
    const rank = (item: ListItem): number => at.get(item.issue.id) ?? order.length;
    return underParents(
        items
            .map((item, i) => ({ item, i }))
            .sort((a, b) => rank(a.item) - rank(b.item) || a.i - b.i)
            .map((x) => x.item),
    );
}

// Whether `order`, the band's full order with `block` placed, leaves every row under its own parent
// (the move is a reorder among siblings, not a move to another parent). `items` is the band's full
// list. The block's first row must not sit inside the rows of a parent that is not its own, and
// every row must still follow its parent row.
export function keepsParents(items: ListItem[], order: string[], block: string[]): boolean {
    const byId: Map<string, ListItem> = new Map(items.map((i) => [i.issue.id, i]));
    const list: ListItem[] = order.map((id) => byId.get(id)!);
    if (underParents(list).some((item, i) => item !== list[i])) {
        return false;
    }
    const first: number = order.indexOf(block[0]!);
    const before: ListItem | undefined = list[first - 1];
    const after: ListItem | undefined = list[first + block.length];
    if (!before || !after) {
        return true;
    }
    const around: string[] = [...before.parents, before.issue.id].filter((id) => after.parents.includes(id));
    return around.every((id) => list[first]!.parents.includes(id));
}

function parentId(item: ListItem): string | null {
    return item.chain.length > 0 ? item.chain[item.chain.length - 1]!.id : null;
}

// Splits the list into groups. Items at the top never share a group.
export function groupItems(items: ListItem[]): ListGroup[] {
    const out: ListGroup[] = [];
    for (const item of items) {
        const last: ListGroup | undefined = out[out.length - 1];
        const parent: string | null = parentId(item);
        if (last && parent !== null && parentId(last.items[0]!) === parent) {
            last.items.push(item);
        } else {
            out.push({ chain: item.chain, items: [item] });
        }
    }
    return out;
}

// How many items start at `at`: the item and the unbroken run directly below it that descend from it.
function runLength(items: ListItem[], at: number): number {
    const id: string = items[at]!.issue.id;
    let end: number = at + 1;
    while (end < items.length && items[end]!.parents.includes(id)) {
        end++;
    }
    return end - at;
}

// The block a move carries (epic #159, D1): the item and the unbroken run of rows directly below
// it that descend from it. `items` is the full list, so rows a filter or a collapse hides go with it.
// A row that sits apart from its parent row is not in it.
export function blockOf(items: ListItem[], id: string): string[] {
    const at: number = items.findIndex((i) => i.issue.id === id);
    if (at < 0) {
        return [id];
    }
    return items.slice(at, at + runLength(items, at)).map((i) => i.issue.id);
}

// `order` with `block` taken out and put directly before `before`, or at the end when `before` is
// null or not in the rest. The block and every other row keep their order (D3).
export function insertBlock(order: string[], block: string[], before: string | null): string[] {
    const rest: string[] = order.filter((x) => !block.includes(x));
    const at: number = before === null ? -1 : rest.indexOf(before);
    rest.splice(at < 0 ? rest.length : at, 0, ...block);
    return rest;
}

// A header's block (epic #159, D1): every row of its group in the full list, indented rows and
// rows a filter or a collapse hides included. `shown` names the rows of the group as shown; a group
// of the full list that holds any of them goes with the header, in the order of the full list.
// Each row brings the block of rows indented under it, so a row under it that draws as a group of
// its own does not stay behind (G4, G29).
export function headerBlock(items: ListItem[], shown: string[]): string[] {
    const wanted: Set<string> = new Set(shown);
    const block: Set<string> = new Set();
    for (const group of groupItems(items)) {
        if (group.items.some((i) => wanted.has(i.issue.id))) {
            group.items.forEach((i) => blockOf(items, i.issue.id).forEach((x) => block.add(x)));
        }
    }
    return items.map((i) => i.issue.id).filter((x) => block.has(x));
}

// The start of the largest unit that ends at `end` (inclusive) and does not hold `end + 1`: a block
// of rows under a parent row, or a group under one header. `end` itself when it is neither.
function unitEndingAt(visible: ListItem[], end: number): number {
    let unit: number = end;
    for (let j = 0; j < end; j++) {
        if (j + runLength(visible, j) === end + 1) {
            unit = j;
            break;
        }
    }
    const group: ListGroup | undefined = groupItems(visible).find((g) => g.items[g.items.length - 1] === visible[end]);
    const start: number = group ? visible.indexOf(group.items[0]!) : end;
    return group && group.chain.length > 0 && !group.items.includes(visible[end + 1]!) ? Math.min(unit, start) : unit;
}

// How many items the largest unit that starts at `at` holds: a block or a group.
function unitStartingAt(visible: ListItem[], at: number): number {
    const group: ListGroup | undefined = groupItems(visible).find((g) => g.items[0] === visible[at]);
    return Math.max(runLength(visible, at), group && group.chain.length > 0 ? group.items.length : 1);
}

// The full order after a one-place keyboard step of `block` (epic #159, D2). `all` is the full list
// and `visible` the shown items. With `unit` false the block is one row and passes one shown item.
// Otherwise it passes the whole neighbouring unit: moving up, the largest group or block that ends
// directly above and does not hold the moved one; moving down, the one that starts directly below.
// The landing place is set in the full list, directly before a shown item, so a step never lands
// between a collapsed parent row and its hidden rows. Null when nothing can move, or when the step
// would put the block under another parent (placeAtGap).
function stepUnit(all: ListItem[], visible: ListItem[], block: string[], by: -1 | 1, unit: boolean): string[] | null {
    const inBlock: Set<string> = new Set(block);
    let first: number = -1;
    let last: number = -1;
    visible.forEach((item, i) => {
        if (inBlock.has(item.issue.id)) {
            first = first < 0 ? i : first;
            last = i;
        }
    });
    if (first < 0) {
        return null;
    }
    let before: string | null;
    if (by < 0) {
        if (first === 0) {
            return null;
        }
        before = visible[unit ? unitEndingAt(visible, first - 1) : first - 1]!.issue.id;
    } else {
        const start: number = last + 1;
        if (start >= visible.length) {
            return null;
        }
        const length: number = unit ? unitStartingAt(visible, start) : 1;
        before = visible[start + length]?.issue.id ?? null;
    }
    const placed: GapPlacement = placeAtGap(all, block, before, visible.map((i) => i.issue.id));
    return placed.kind === "order" ? placed.order : null;
}

// A one-place keyboard step of a row (epic #159, D1, D2, D3): a row with rows under it moves with
// them past the whole neighbouring unit; a single row passes one shown item.
// A single row that cannot pass one item without entering another parent's rows passes the whole
// neighbouring unit instead.
export function stepBlock(all: ListItem[], visible: ListItem[], id: string, by: -1 | 1): string[] | null {
    const block: string[] = blockOf(all, id);
    return stepUnit(all, visible, block, by, block.length > 1) ?? (block.length > 1 ? null : stepUnit(all, visible, block, by, true));
}

// A one-place keyboard step of the header of the group whose first shown row is `first` (D1, D2, D4).
// The whole group moves, and it passes the whole neighbouring group or block. The group is found
// among the groups the list draws, from `shown`, the rows before a collapse hides any (G4, G6).
export function stepHeader(all: ListItem[], shown: ListItem[], visible: ListItem[], first: string, by: -1 | 1): string[] | null {
    const group: ListGroup | undefined = groupItems(shown).find((g) => g.items.some((i) => i.issue.id === first));
    if (!group) {
        return null;
    }
    return stepUnit(all, visible, headerBlock(all, group.items.map((i) => i.issue.id)), by, true);
}

// The full order after a drop of `block` at the gap before the shown row `before`, or at the end
// of the band when `before` is null (epic #159, D3, D5). `shown` is the rows the gaps sit between,
// the full order when nothing is hidden. Null when the drop changes nothing: a gap inside the block,
// or one right next to it, rows hidden between them included (G13).
export function dropOrder(order: string[], block: string[], before: string | null, shown: string[] = order): string[] | null {
    if (before !== null && block.includes(before)) {
        return null;
    }
    const at: number = before === null ? shown.length : shown.indexOf(before);
    if (at > 0 && block.includes(shown[at - 1]!)) {
        return null;
    }
    const next: string[] = insertBlock(order, block, before);
    return next.length === order.length && next.every((x, i) => x === order[i]) ? null : next;
}

// The gap nearest the pointer among the shown rows (D5): the shown row below it, or null below the
// last row. `middles` are the rows' vertical midpoints in page order.
export function gapAt(middles: number[], y: number): number {
    const at: number = middles.findIndex((m) => y < m);
    return at < 0 ? middles.length : at;
}

// What a drop at a gap does to the band's order.
export type GapPlacement = { kind: "order"; order: string[] } | { kind: "unchanged" } | { kind: "refused" };

// The band's full order after `block` is dropped at the gap before the shown row `before`, or at
// the end of the shown rows when `before` is null. A gap between shown rows is several places in the
// full order when rows are hidden: directly before the shown row below it, or directly after the
// shown row above it and the rows under that row. The first place that keeps every row under its own
// parent wins. A gap that changes nothing is "unchanged"; one with no such place is "refused", so
// the block never moves into another parent's rows.
export function placeAtGap(items: ListItem[], block: string[], before: string | null, shown: string[]): GapPlacement {
    const order: string[] = items.map((i) => i.issue.id);
    const first: string[] | null = dropOrder(order, block, before, shown);
    if (first === null) {
        return { kind: "unchanged" };
    }
    if (keepsParents(items, first, block)) {
        return { kind: "order", order: first };
    }
    const above: string | undefined = shown[(before === null ? shown.length : shown.indexOf(before)) - 1];
    // A filter can hide the start of the group below the gap. Walk back over
    // hidden siblings of that group, stopping at the previous visible row.
    if (before !== null) {
        let at = order.indexOf(before);
        const moving = items.find((item) => item.issue.id === block[0])!;
        const otherParents = items[at]!.parents.filter((id) => !moving.parents.includes(id));
        while (at > 0 && order[at - 1] !== above && items[at - 1]!.parents.some((id) => otherParents.includes(id))) {
            at--;
        }
        if (order[at] !== before) {
            const candidate = insertBlock(order, block, order[at]!);
            if (keepsParents(items, candidate, block)) {
                return { kind: "order", order: candidate };
            }
        }
    }
    if (above === undefined) {
        return { kind: "refused" };
    }
    const under: string[] = blockOf(items, above).filter((x) => !block.includes(x));
    const end: number = Math.max(...under.map((x) => order.indexOf(x)));
    const after: string | undefined = order.slice(end + 1).find((x) => !block.includes(x));
    const second: string[] = insertBlock(order, block, after ?? null);
    return !second.every((x, i) => x === order[i]) && keepsParents(items, second, block) ? { kind: "order", order: second } : { kind: "refused" };
}
