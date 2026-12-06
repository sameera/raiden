// @vitest-environment jsdom
// Story #220: the issue body is GitHub's rendered HTML, cleaned again by Raiden (D4, R1).
import { describe, expect, it } from "vitest";
import { cleanBody } from "./cleanbody.ts";

function clean(html: string): HTMLElement {
    const host: HTMLElement = document.createElement("div");
    host.append(cleanBody(html, document));
    return host;
}

const HOSTILE: string[] = [
    `<script>alert(1)</script><p>text</p>`,
    `<img src=x onerror="alert(1)">`,
    `<a href="javascript:alert(1)">x</a>`,
    `<a href=" JaVaScRiPt:alert(1)">x</a>`,
    `<a href="data:text/html,<script>alert(1)</script>">x</a>`,
    `<img src="javascript:alert(1)">`,
    `<form action="https://evil.example"><input name="q"><button>go</button></form>`,
    `<iframe src="https://evil.example"></iframe>`,
    `<svg><script>alert(1)</script><a xlink:href="javascript:alert(1)"><text>x</text></a></svg>`,
    `<math><mi xlink:href="javascript:alert(1)">x</mi></math>`,
    `<style>body{display:none}</style><p style="position:fixed">x</p>`,
    `<object data="x"></object><embed src="x"><link rel="stylesheet" href="x"><meta http-equiv="refresh" content="0;url=x"><base href="https://evil.example/">`,
    `<p onclick="alert(1)" onmouseover="alert(2)">x</p>`,
    `<details open ontoggle="alert(1)"><summary>s</summary></details>`,
    `<noscript><p title="</noscript><img src=x onerror=alert(1)>"></noscript>`,
    `<template><script>alert(1)</script></template>`,
    `<table><tr><td><style><img src=x onerror=alert(1)></style></td></tr></table>`,
    `<input type="text" value="x" autofocus onfocus="alert(1)">`,
    `<textarea><script>alert(1)</script></textarea>`,
    `<a href="https://ok.example" target="_self" rel="opener">x</a>`,
];

// Every element and attribute the cleaned body may carry.
const ELEMENTS: Set<string> = new Set([
    "h1", "h2", "h3", "h4", "h5", "h6", "p", "br", "hr", "ul", "ol", "li", "blockquote", "pre", "code", "em", "strong", "b", "i", "s", "del",
    "ins", "sub", "sup", "kbd", "mark", "details", "summary", "table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption", "a", "img",
    "input", "div", "span", "dl", "dt", "dd", "abbr", "tt", "figure", "figcaption", "picture", "source",
]);

function everything(el: HTMLElement): Element[] {
    return Array.from(el.querySelectorAll("*"));
}

// A small seeded generator, so a failing case can be rerun.
function lcg(seed: number): () => number {
    let s: number = seed >>> 0;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 0x100000000;
    };
}
const TAGS: string[] = ["script", "img", "a", "svg", "math", "form", "input", "iframe", "style", "p", "div", "span", "table", "td", "details", "noscript", "template", "textarea", "b", "li", "ul", "pre", "code"];
const ATTRS: string[] = ["onerror", "onclick", "onload", "href", "src", "style", "target", "rel", "class", "id", "type", "name", "formaction", "srcset", "xlink:href", "action"];
const VALUES: string[] = ["javascript:alert(1)", "x", "https://ok.example/a", "_self", "opener", "data:text/html,x", "alert(1)", "//evil.example", "#top", "<script>", "vbscript:x", "\u0000javascript:x"];

function randomHtml(next: () => number, depth: number = 0): string {
    const pick = <T,>(xs: T[]): T => xs[Math.floor(next() * xs.length)]!;
    const count: number = 1 + Math.floor(next() * 3);
    let out: string = "";
    for (let i = 0; i < count; i++) {
        const tag: string = pick(TAGS);
        const attrs: string = Array.from({ length: Math.floor(next() * 4) }, () => ` ${pick(ATTRS)}="${pick(VALUES)}"`).join("");
        const inner: string = depth < 3 && next() < 0.6 ? randomHtml(next, depth + 1) : pick(["text", "<b>b</b>", "</p><script>x</script>", ""]);
        out += `<${tag}${attrs}>${inner}${next() < 0.8 ? `</${tag}>` : ""}`;
    }
    return out;
}

describe("the cleaned issue body (story #220)", () => {
    it("runs no script and shows no handler, form or frame from a hostile body (219:G8)", () => {
        for (const html of HOSTILE) {
            const host: HTMLElement = clean(html);
            expect(host.querySelector("script, style, iframe, object, embed, form, svg, math, template, noscript, textarea, button, link, meta, base, select"), html).toBeNull();
            for (const el of everything(host)) {
                expect(Array.from(el.attributes).filter((a) => /^on/i.test(a.name)), html).toEqual([]);
                expect(el.hasAttribute("style"), html).toBe(false);
                for (const name of ["href", "src"]) {
                    expect(el.getAttribute(name) ?? "https://ok.example", html).toMatch(/^https?:\/\//i);
                }
            }
        }
    });

    it("keeps only allowed elements and safe attributes whatever the body is, a property over generated bodies (219:G8)", () => {
        const next: () => number = lcg(220);
        for (let i = 0; i < 400; i++) {
            const html: string = randomHtml(next);
            const host: HTMLElement = clean(html);
            for (const el of everything(host)) {
                expect(ELEMENTS.has(el.localName), `${el.localName} from ${html}`).toBe(true);
                expect(el.namespaceURI).toBe("http://www.w3.org/1999/xhtml");
                for (const attr of Array.from(el.attributes)) {
                    expect(/^on/i.test(attr.name) || attr.name === "style", `${attr.name} from ${html}`).toBe(false);
                    if (attr.name === "href" || attr.name === "src") {
                        expect(attr.value, html).toMatch(/^https?:\/\/|^mailto:/i);
                    }
                }
                if (el.localName === "input") {
                    expect(el.getAttribute("type")).toBe("checkbox");
                    expect(el.hasAttribute("disabled")).toBe(true);
                }
            }
        }
    });

    it("keeps GitHub's headings, lists, task lists, tables, code blocks, links and images (219:G9)", () => {
        const host: HTMLElement = clean(
            `<h2>Title</h2><p>a <strong>b</strong> <em>c</em> <code>d</code></p><ul><li>one</li></ul><ol start="3"><li>x</li></ol>` +
                `<ul class="contains-task-list"><li class="task-list-item"><input type="checkbox" class="task-list-item-checkbox" checked disabled> done</li></ul>` +
                `<table><thead><tr><th align="left">h</th></tr></thead><tbody><tr><td>c</td></tr></tbody></table>` +
                `<div class="highlight highlight-source-js"><pre><span class="pl-k">const</span> x</pre></div>` +
                `<p><a href="https://example.com/p">link</a><img src="https://camo.githubusercontent.com/abc" alt="shot" width="10"></p><blockquote>q</blockquote><hr>`,
        );
        for (const sel of ["h2", "p strong", "p em", "p code", "ul li", "ol[start='3'] li", "li input[type=checkbox][disabled][checked]", "table thead th", "tbody td", "pre", "a[href='https://example.com/p']", "img[src='https://camo.githubusercontent.com/abc'][alt='shot']", "blockquote", "hr"]) {
            expect(host.querySelector(sel), sel).not.toBeNull();
        }
        expect(host.querySelector("pre")!.textContent).toBe("const x");
        expect(host.querySelector("pre span")).toBeNull();
    });

    it("shows a diagram or math block as code (219:G9)", () => {
        const host: HTMLElement = clean(`<pre lang="mermaid"><code>graph TD; A--&gt;B</code></pre><p><math-renderer class="js-inline-math">x^2</math-renderer></p>`);
        expect(host.querySelector("pre code")!.textContent).toBe("graph TD; A-->B");
        expect(host.textContent).toContain("x^2");
        expect(host.querySelector("math-renderer")).toBeNull();
    });

    it("opens every link in a new tab with no handle back to Raiden (219:G10)", () => {
        const host: HTMLElement = clean(
            `<a href="https://a.example">a</a><a href="https://b.example" target="_self" rel="opener">b</a><a href="mailto:x@y.example">m</a><a href="#user-content-x">anchor</a><a href="javascript:x">j</a>`,
        );
        const links: HTMLAnchorElement[] = Array.from(host.querySelectorAll("a"));
        expect(links).toHaveLength(5);
        for (const a of links) {
            expect(a.getAttribute("target")).toBe("_blank");
            expect(a.getAttribute("rel")).toBe("noopener noreferrer");
        }
        expect(links[3]!.hasAttribute("href")).toBe(false);
        expect(links[4]!.hasAttribute("href")).toBe(false);
    });

    it("opens every link in a new tab, a property over generated bodies (219:G10)", () => {
        const next: () => number = lcg(10);
        for (let i = 0; i < 200; i++) {
            const host: HTMLElement = clean(randomHtml(next));
            for (const a of Array.from(host.querySelectorAll("a"))) {
                expect(a.getAttribute("target")).toBe("_blank");
                expect(a.getAttribute("rel")).toBe("noopener noreferrer");
            }
        }
    });
});
