import type { ComponentChildren, VNode } from "preact";
import { useIssueSheet } from "./issuesheet.tsx";
import { useRepo } from "./repo.tsx";
import { WorkItemIcon, type WorkItemKind } from "./workitemicon.tsx";

// The address of a page in the current repository, or null when no repository is known.
export function repoPage(repoUrl: string | undefined, path: string): string | null {
    return repoUrl ? `${repoUrl.replace(/\/+$/, "")}/${path}` : null;
}

interface ExternalLinkProps {
    href: string;
    class?: string;
    children: ComponentChildren;
}

// A native link that opens GitHub in a new tab with no handle back to Raiden. It is not
// draggable, so a drag that starts on it drags the row it sits in. The click stays inside Raiden:
// GitHub's own handlers listen on the page and must not take over the click. The browser still
// opens the link.
export function ExternalLink({ href, class: className, children }: ExternalLinkProps): VNode {
    return (
        <a
            class={className}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            draggable={false}
            onClick={(e: MouseEvent) => e.stopPropagation()}
        >
            {children}
        </a>
    );
}

interface IssueLinkProps {
    href: string;
    class?: string;
    label?: string;
    // The issue the link stands for: its repository ("owner/name"), number and the title shown.
    repo: string;
    num: number;
    title: string;
    children: ComponentChildren;
}

// A plain click: the primary button with no Ctrl, Cmd, Shift or Alt held (story #220, D1).
function plainClick(e: MouseEvent): boolean {
    return e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey;
}

// The one link every issue reference is built from (story #220, D2). It is a native link to the
// issue's GitHub page. A plain click opens the issue in the issue sheet instead. Every other way of
// following it, a modified click, a middle click or the context menu, is left to the browser (D1).
export function IssueLink({ href, class: className, repo, num, title, label, children }: IssueLinkProps): VNode {
    const sheet = useIssueSheet();
    return (
        <a
            class={className}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            draggable={false}
            aria-label={label}
            aria-description={sheet ? "Opens a preview of the issue. Ctrl+Click opens it on GitHub." : undefined}
            onClick={(e: MouseEvent) => {
                e.stopPropagation();
                if (sheet && plainClick(e)) {
                    e.preventDefault();
                    sheet.open({ repo, num, title, href }, e.currentTarget as HTMLElement);
                }
            }}
        >
            {children}
        </a>
    );
}

interface IssueRefProps {
    num: number;
    title: string;
    kind?: WorkItemKind;
}

// The number and title of one issue. The whole reference is a link to the issue in the current
// repository. With no repository address it is plain text.
export function IssueRef({ num, title, kind }: IssueRefProps): VNode {
    const current = useRepo();
    const repoUrl: string | undefined = current?.url;
    const body: VNode = (
        <>
            <span class="rd-ref__num">#{num}</span>
            {kind && <span class="rd-ref__icon" data-kind={kind} role="img" aria-label={kind}><WorkItemIcon kind={kind} /></span>}
            <span class="rd-ref__title">{title}</span>
        </>
    );
    const href: string | null = repoPage(repoUrl, `issues/${num}`);
    const repo: string | undefined = current ? `${current.owner}/${current.name}` : undefined;
    return href === null || repo === undefined ? (
        <span class="rd-ref">{body}</span>
    ) : (
        <IssueLink class="rd-ref" href={href} repo={repo} num={num} title={title}>
            {body}
        </IssueLink>
    );
}
