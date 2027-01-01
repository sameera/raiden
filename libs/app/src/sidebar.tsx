import type { ComponentChildren, VNode } from "preact";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { ActiveSprintIcon, FeaturesIcon, GroomingIcon, SettingsIcon, SidebarIcon, TimelineIcon } from "./icons.tsx";
import { Tooltip } from "./tooltip.tsx";
import { PROJECT_NAME, SPRINT } from "./sample.ts";

export type PageId = "grooming" | "active" | "timeline" | "features" | "settings";

interface NavItemProps {
    page: PageId;
    current: PageId;
    onSelect: (page: PageId) => void;
    icon: VNode;
    label: string;
    children: ComponentChildren;
}

function NavItem({ page, current, onSelect, icon, label, children }: NavItemProps): VNode {
    return (
        <Tooltip text={label}>
            <button
                type="button"
                class="rd-nav-item"
                aria-label={label}
                data-label={label}
                aria-current={page === current ? "page" : undefined}
                onClick={() => onSelect(page)}
            >
                {icon}
                <span class="rd-nav-item__label">{children}</span>
            </button>
        </Tooltip>
    );
}

interface SidebarProps {
    current: PageId;
    onSelect: (page: PageId) => void;
    collapsed: boolean;
    onToggle?: () => void;
    // The host's sign-in control, drawn above the sprint footer.
    account?: VNode;
}

export function Sidebar({ current, onSelect, collapsed, onToggle, account }: SidebarProps): VNode {
    const item = { current, onSelect };
    return (
        <nav class={`rd-nav${collapsed ? " rd-nav--collapsed" : ""}`} aria-label="Raiden pages">
            {onToggle && (
                <button
                    type="button"
                    class="rd-icon-btn rd-nav__toggle"
                    aria-expanded={!collapsed}
                    aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                    onClick={onToggle}
                >
                    <SidebarIcon />
                </button>
            )}
            <div class="rd-nav__brand">
                <span class="rd-nav__word">Raiden</span>
                <span class="rd-nav__proj" title={`Project: ${PROJECT_NAME}`}>
                    {PROJECT_NAME}
                </span>
            </div>
            <div class="rd-nav__group">Sprint</div>
            <NavItem page="active" icon={<ActiveSprintIcon />} label="Active Sprint" {...item}>
                Active Sprint
            </NavItem>
            <div class="rd-nav__group">Planning</div>
            <NavItem page="grooming" icon={<GroomingIcon />} label="Grooming" {...item}>
                Grooming
            </NavItem>
            <NavItem page="timeline" icon={<TimelineIcon />} label="Timeline" {...item}>
                Timeline
            </NavItem>
            <NavItem page="features" icon={<FeaturesIcon />} label="Features" {...item}>
                Features
            </NavItem>
            <div class="rd-nav__sep" />
            <NavItem page="settings" icon={<SettingsIcon />} label="Settings" {...item}>
                Settings
            </NavItem>
            {account}
            <div class="rd-nav__foot">
                <b>{SPRINT.current}</b> ends in {SPRINT.daysLeft} days
                <br />
                Next: {SPRINT.next.name}, {SPRINT.next.dates}
            </div>
        </nav>
    );
}

export function MobileNavigation({ current, onSelect, account }: Pick<SidebarProps, "current" | "onSelect" | "account">): VNode {
    const [open, setOpen] = useState(false);
    const wrap = useRef<HTMLDivElement>(null);
    const trigger = useRef<HTMLButtonElement>(null);
    const sheet = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => {
        const bar = wrap.current?.closest(".rd-banner") ?? wrap.current;
        const panel = sheet.current;
        if (!open || !bar || !panel) return;
        // The title bar scrolls with the page and may be partially above the viewport.
        const align = (): void => {
            panel.style.top = `${Math.max(0, bar.getBoundingClientRect().bottom)}px`;
        };
        align();
        window.addEventListener("scroll", align);
        window.addEventListener("resize", align);
        const dismiss = (event: Event): void => {
            if (wrap.current && !event.composedPath().includes(wrap.current)) setOpen(false);
        };
        document.addEventListener("pointerdown", dismiss, true);
        document.addEventListener("focusin", dismiss, true);
        return () => {
            window.removeEventListener("scroll", align);
            window.removeEventListener("resize", align);
            document.removeEventListener("pointerdown", dismiss, true);
            document.removeEventListener("focusin", dismiss, true);
        };
    }, [open]);
    const close = (): void => {
        setOpen(false);
        trigger.current?.focus();
    };
    return (
        <div class="rd-mobile-nav" ref={wrap} onKeyDown={(event) => {
            if (event.key === "Escape" && open) close();
        }}>
            <button type="button" class="rd-icon-btn" ref={trigger} aria-label={open ? "Close navigation" : "Navigation"} aria-expanded={open} onClick={() => setOpen(!open)}>
                <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                    <path d={open ? "M4 4l12 12M16 4L4 16" : "M2 5h16M2 10h16M2 15h16"} />
                </svg>
            </button>
            {open && (
                <div class="rd-mobile-nav__sheet" ref={sheet} onClick={(event) => {
                    if (event.target === event.currentTarget) close();
                }}>
                    <Sidebar current={current} account={account} collapsed={false} onSelect={(page) => {
                        close();
                        onSelect(page);
                    }} />
                </div>
            )}
        </div>
    );
}
