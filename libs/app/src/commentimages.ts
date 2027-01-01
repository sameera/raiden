// An image in a comment that cannot be loaded says so (epic #438, story #441, D10). GitHub's
// addresses for uploaded images stop working after 5 minutes, and a refresh brings new ones. The
// page's own rules refuse some addresses, which no refresh can help, so those show their
// alternative text. Nothing here sends a request.

const LOST: string = "This image could not be loaded. Refresh may bring it back.";

// What an image that no refresh can help shows: its alternative text.
const altText = (alt: string): string => alt.trim() || "Image not shown";

function standInPlace(text: string, doc: Document): HTMLSpanElement {
    const place: HTMLSpanElement = doc.createElement("span");
    place.className = "rd-comments__noimage";
    place.textContent = text;
    return place;
}

// Stands in for an image whose address is relative or missing, which cleaning drops.
export const noAddress = (alt: string, doc: Document): HTMLSpanElement => standInPlace(altText(alt), doc);

// An address without its fragment, which the browser leaves out of what it reports as refused.
function address(value: string): string {
    try {
        const url: URL = new URL(value);
        url.hash = "";
        return url.href;
    } catch {
        return value;
    }
}

// Watches the images of one comment, before they are put on the page. The rules are the page's
// own, so only the browser's report says what they refused. It can come before or after the
// image's error. The returned function stops watching.
export function watchImages(body: ParentNode, doc: Document): () => void {
    const images: HTMLImageElement[] = Array.from(body.querySelectorAll("img"));
    if (images.length === 0) {
        return () => undefined;
    }
    const refused: Set<string> = new Set();
    // What stands in the place of each image that failed.
    const places: Map<HTMLImageElement, HTMLSpanElement> = new Map();
    const replace = (img: HTMLImageElement): void => {
        const shown: string = refused.has(address(img.src)) ? altText(img.alt) : LOST;
        const place: HTMLSpanElement | undefined = places.get(img);
        if (place) {
            place.textContent = shown;
            return;
        }
        const made: HTMLSpanElement = standInPlace(shown, doc);
        places.set(img, made);
        img.replaceWith(made);
    };
    for (const img of images) {
        img.addEventListener("error", () => replace(img));
    }
    const onRefused = (event: SecurityPolicyViolationEvent): void => {
        // A report-only rule blocks nothing.
        if (event.effectiveDirective !== "img-src" || event.disposition === "report") {
            return;
        }
        const url: string = address(event.blockedURI);
        for (const img of images) {
            if (address(img.src) === url) {
                refused.add(url);
                replace(img);
            }
        }
    };
    doc.addEventListener("securitypolicyviolation", onRefused);
    return () => doc.removeEventListener("securitypolicyviolation", onRefused);
}
