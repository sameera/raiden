// Cleans the HTML GitHub renders for an issue body before the issue sheet shows it (story #220,
// D4, R1, G8, G9, G10). In the extension the sheet runs inside github.com, so a gap here would run
// a script as the lead. The body is parsed into an inert document and copied, node by node, into a
// fresh fragment: only allowed elements and attributes are made, nothing is serialized back to
// text, and no markup the body wrote reaches the page as written.

// Elements the sheet keeps. GitHub's structure: headings, lists, task lists, tables, code blocks,
// links and images.
const ALLOWED: ReadonlySet<string> = new Set([
    "h1", "h2", "h3", "h4", "h5", "h6", "p", "br", "hr", "ul", "ol", "li", "blockquote", "pre", "code", "em", "strong", "b", "i", "s", "del",
    "ins", "sub", "sup", "kbd", "mark", "details", "summary", "table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption", "a", "img",
    "input", "div", "span", "dl", "dt", "dd", "abbr", "tt",
]);
// Elements dropped together with everything inside them.
const DROPPED: ReadonlySet<string> = new Set([
    "script", "style", "iframe", "frame", "frameset", "object", "embed", "applet", "template", "noscript", "noembed", "noframes", "svg", "math",
    "textarea", "select", "option", "button", "title", "head", "link", "meta", "base", "audio", "video", "canvas", "dialog", "slot",
]);
// The attributes each kept element may carry, besides none.
const ATTRIBUTES: Readonly<Record<string, readonly string[]>> = {
    a: ["href", "title"],
    img: ["src", "alt", "title", "width", "height"],
    ol: ["start"],
    td: ["align", "colspan", "rowspan"],
    th: ["align", "colspan", "rowspan"],
    details: ["open"],
    abbr: ["title"],
};
const ALIGN: ReadonlySet<string> = new Set(["left", "right", "center"]);

// An address the body may link to or load an image from. Anything else loses the attribute.
function safeAddress(value: string, allowMail: boolean): string | null {
    const trimmed: string = value.trim();
    if (/^https?:\/\//i.test(trimmed)) {
        try {
            const url: URL = new URL(trimmed);
            return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
        } catch {
            return null;
        }
    }
    return allowMail && /^mailto:[^\s<>"]+$/i.test(trimmed) ? trimmed : null;
}

function copyAttributes(from: Element, to: HTMLElement): void {
    const tag: string = from.localName;
    for (const name of ATTRIBUTES[tag] ?? []) {
        const value: string | null = from.getAttribute(name);
        if (value === null) {
            continue;
        }
        if (name === "href" || name === "src") {
            const safe: string | null = safeAddress(value, name === "href");
            if (safe !== null) {
                to.setAttribute(name, safe);
            }
        } else if (name === "align") {
            if (ALIGN.has(value.toLowerCase())) {
                to.setAttribute(name, value.toLowerCase());
            }
        } else if (name === "start" || name === "colspan" || name === "rowspan" || name === "width" || name === "height") {
            if (/^\d{1,4}$/.test(value)) {
                to.setAttribute(name, value);
            }
        } else if (name === "open") {
            to.setAttribute(name, "");
        } else {
            to.setAttribute(name, value);
        }
    }
}

// Makes what stands in the place of an image with no usable address, from its alternative text.
export type ImageStandIn = (alt: string, doc: Document) => Node;

function copy(from: Node, into: Node, doc: Document, standIn?: ImageStandIn): void {
    for (const child of Array.from(from.childNodes)) {
        if (child.nodeType === 3) {
            into.appendChild(doc.createTextNode(child.nodeValue ?? ""));
            continue;
        }
        if (child.nodeType !== 1) {
            continue;
        }
        const el: Element = child as Element;
        const tag: string = el.localName;
        if (el.namespaceURI !== "http://www.w3.org/1999/xhtml" || DROPPED.has(tag)) {
            continue;
        }
        if (tag === "input") {
            // Only a task list's checkbox, shown read-only.
            if ((el.getAttribute("type") ?? "").toLowerCase() === "checkbox") {
                const box: HTMLInputElement = doc.createElement("input");
                box.setAttribute("type", "checkbox");
                box.setAttribute("disabled", "");
                if (el.hasAttribute("checked")) {
                    box.setAttribute("checked", "");
                }
                into.appendChild(box);
            }
            continue;
        }
        if (tag === "img" && safeAddress(el.getAttribute("src") ?? "", false) === null) {
            if (standIn) {
                into.appendChild(standIn(el.getAttribute("alt") ?? "", doc));
            }
            continue;
        }
        if (!ALLOWED.has(tag)) {
            // An unknown element keeps its content, so a diagram or math block still shows its text.
            copy(el, into, doc, standIn);
            continue;
        }
        const made: HTMLElement = doc.createElement(tag);
        copyAttributes(el, made);
        if (tag === "a") {
            // Every link leaves Raiden in a new tab and holds no handle back to it (G10). A link
            // with no usable address stays as text inside the anchor.
            made.setAttribute("target", "_blank");
            made.setAttribute("rel", "noopener noreferrer");
        }
        if (tag === "img") {
            made.setAttribute("referrerpolicy", "no-referrer");
            made.setAttribute("loading", "lazy");
        }
        // A code block shows plain text: GitHub's syntax spans give no colour here.
        if (tag === "pre") {
            const code: HTMLElement = doc.createElement("code");
            code.appendChild(doc.createTextNode(el.textContent ?? ""));
            made.appendChild(code);
            into.appendChild(made);
            continue;
        }
        if (tag !== "img" && tag !== "br" && tag !== "hr") {
            copy(el, made, doc, standIn);
        }
        into.appendChild(made);
    }
}

// The cleaned body as a fragment of `doc`, ready to insert. An image with no usable address leaves
// nothing, unless the caller gives a stand-in for it.
export function cleanBody(html: string, doc: Document, standIn?: ImageStandIn): DocumentFragment {
    const parsed: Document = new DOMParser().parseFromString(html, "text/html");
    const out: DocumentFragment = doc.createDocumentFragment();
    copy(parsed.body, out, doc, standIn);
    return out;
}
