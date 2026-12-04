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

// The items in the lead's order. Items the order does not name keep their tree order, after the
// named ones.
export function orderItems(items: ListItem[], order: string[] | null): ListItem[] {
    if (order === null) {
        return items;
    }
    const at: Map<string, number> = new Map(order.map((id, i) => [id, i]));
    const rank = (item: ListItem): number => at.get(item.issue.id) ?? order.length;
    return items
        .map((item, i) => ({ item, i }))
        .sort((a, b) => rank(a.item) - rank(b.item) || a.i - b.i)
        .map((x) => x.item);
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

// The full order after a one-place keyboard step of `id` (epic #159, D2). `all` is the full list
// and `visible` the shown items. A single row passes one shown item. A parent row passes the whole
// neighbouring block: moving up, the largest block that ends directly above and does not hold the
// moved one; moving down, the block that starts directly below. The landing place is set in the
// full list, directly before a shown item, so a step never lands between a collapsed parent row
// and its hidden rows. Null when nothing can move.
export function stepBlock(all: ListItem[], visible: ListItem[], id: string, by: -1 | 1): string[] | null {
    const block: string[] = blockOf(all, id);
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
    const order: string[] = all.map((i) => i.issue.id);
    if (by < 0) {
        if (first === 0) {
            return null;
        }
        let unit: number = first - 1;
        if (block.length > 1) {
            for (let j = 0; j < first - 1; j++) {
                if (j + runLength(visible, j) === first) {
                    unit = j;
                    break;
                }
            }
        }
        return insertBlock(order, block, visible[unit]!.issue.id);
    }
    const start: number = last + 1;
    if (start >= visible.length) {
        return null;
    }
    const length: number = block.length > 1 ? runLength(visible, start) : 1;
    return insertBlock(order, block, visible[start + length]?.issue.id ?? null);
}
