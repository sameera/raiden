import type { VNode } from "preact";

const SVG = { viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "stroke-width": 1.5, "aria-hidden": true };

export function GroomingIcon(): VNode {
    return (
        <svg {...SVG} stroke-linecap="round" stroke-linejoin="round">
            <path d="M2 4h6M2 8h4M2 12h6" />
            <path d="M10 4.5h4v7h-4z" />
        </svg>
    );
}
export function ActiveSprintIcon(): VNode {
    return (
        <svg {...SVG} stroke-linecap="round" stroke-linejoin="round">
            <path d="M1.5 8h3l2-4.5 3 9 2-4.5h3" />
        </svg>
    );
}
export function TimelineIcon(): VNode {
    return (
        <svg {...SVG} stroke-linecap="round">
            <path d="M2.5 4h6M5.5 8h8M3.5 12h5" />
        </svg>
    );
}
export function FeaturesIcon(): VNode {
    return (
        <svg {...SVG} stroke-linecap="round" stroke-linejoin="round">
            <rect x="2" y="2" width="4.5" height="4.5" rx="1" />
            <circle cx="12" cy="5" r="2" />
            <circle cx="7" cy="12" r="2" />
            <path d="M6.5 4.5 10 5M5 6.5l1.5 3.6M11 6.8 8.2 10.4" />
        </svg>
    );
}
export function SettingsIcon(): VNode {
    return (
        <svg {...SVG} stroke-linecap="round">
            <circle cx="8" cy="8" r="2.2" />
            <path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4" />
        </svg>
    );
}

export function SidebarIcon(): VNode {
    return (
        <svg {...SVG} stroke-linecap="round" stroke-linejoin="round">
            <rect x="2" y="3" width="12" height="10" rx="1.5" />
            <path d="M6 3v10" />
        </svg>
    );
}
// A neutral person mark. It stands in for an avatar picture that did not load.
export function PersonIcon(): VNode {
    return (
        <svg {...SVG} stroke-linecap="round" stroke-linejoin="round">
            <circle cx="8" cy="5.5" r="2.5" />
            <path d="M3 13.5c0-2.5 2.2-4 5-4s5 1.5 5 4" />
        </svg>
    );
}

export function PlusIcon(): VNode {
    return (
        <svg {...SVG} stroke-linecap="round">
            <path d="M8 3v10M3 8h10" />
        </svg>
    );
}
export function MilestoneIcon(): VNode {
    return (
        <svg {...SVG} stroke-linecap="round" stroke-linejoin="round">
            <path d="M8 1.5v13M3 3.5h8l2 2-2 2H3z" />
        </svg>
    );
}
export function ExternalIcon(): VNode {
    return (
        <svg {...SVG} stroke-linecap="round" stroke-linejoin="round">
            <path d="M9.5 2.5h4v4M13.5 2.5l-6 6M11.5 9.5v4h-9v-9h4" />
        </svg>
    );
}
export function TeamIcon(): VNode {
    return (
        <svg {...SVG} stroke-width={1.6} stroke-linecap="round">
            <circle cx="5.5" cy="5.5" r="2.2" />
            <circle cx="11" cy="6.5" r="1.8" />
            <path d="M1.8 13c.4-2.2 1.8-3.4 3.7-3.4s3.3 1.2 3.7 3.4M9.6 10c1.7-.4 3.6.5 4.1 3" />
        </svg>
    );
}
