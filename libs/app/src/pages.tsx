import type { VNode } from "preact";
import type { PageId } from "./sidebar.tsx";
import { Eyebrow } from "./eyebrow.tsx";

interface Placeholder {
    title: string;
    text: string;
}

const PLACEHOLDERS: Record<PageId, Placeholder> = {
    grooming: { title: "Grooming", text: "The grooming page is not built yet." },
    active: { title: "Active Sprint", text: "Active Sprint needs a GitHub sign-in. Sign in to see the current sprint's issues." },
    timeline: { title: "Timeline", text: "The timeline shows epics and stories over sprints here. It is not built yet." },
    features: { title: "Features", text: "Features needs a GitHub sign-in. Sign in to see how features and concepts connect." },
    settings: { title: "Settings", text: "Raiden settings show here. They are not built yet." },
};

export function PlaceholderPage({ page }: { page: PageId }): VNode {
    const { title, text } = PLACEHOLDERS[page];
    return (
        <section class="rd-page" aria-labelledby={`rd-page-${page}`}>
            <Eyebrow name={title} />
            <h1 class="rd-text-view-title" id={`rd-page-${page}`}>
                {title}
            </h1>
            <p class="rd-page__placeholder">{text}</p>
        </section>
    );
}
