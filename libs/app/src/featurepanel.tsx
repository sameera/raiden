// The details panel of the Features page (epic #444, story #450; D12, D15, D16, D18), with its search field (story #451; D19). All text from
// issues and concept pages is shown as plain text.
import type { ComponentChildren, VNode } from "preact";
import { useLayoutEffect, useRef } from "preact/hooks";
import type { FeatureGraph, FeatureNode } from "./featuresread.ts";
import { conceptUrl, epicsOf, historyOf, issueUrl, linkBetween, linkedTo, listingPages, ranked, type Epic, type Link, type Selection } from "./graphdetails.ts";
import { searchItems } from "./graphfilters.ts";
import { ExternalLink } from "./links.tsx";
import type { Repo } from "./repo.tsx";

interface PanelProps {
    repo: Repo;
    graph: FeatureGraph;
    selection: Selection;
    onSelect: (selection: Selection) => void;
    // The search text. While it has any, the matches show in place of the rest.
    query: string;
    onQuery: (query: string) => void;
}

const count = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;
const KIND = { feature: "Feature", concept: "Concept" } as const;

function Section({ title, empty, children }: { title: string; empty?: string; children: ComponentChildren[] }): VNode {
    return (
        <section>
            <h3 class="rd-text-body-strong">{title}</h3>
            {children.length > 0 ? <ul>{children}</ul> : <p class="rd-features__muted">{empty}</p>}
        </section>
    );
}

// An item of a list, which selects it.
function Row({ node, note, onSelect }: { node: FeatureNode; note: string; onSelect: PanelProps["onSelect"] }): VNode {
    return (
        <li>
            <button type="button" class="rd-features__row rd-focusable" onClick={() => onSelect({ type: "node", id: node.id })}>
                <i class={`rd-graph-legend__mark rd-graph-legend__mark--${node.type}`} />
                <span>{node.title}</span>
                <span class="rd-features__note rd-text-small">{note}</span>
            </button>
        </li>
    );
}

function IssueNumber({ repo, number }: { repo: Repo; number: number }): VNode {
    return <ExternalLink href={issueUrl(repo, number)}>{`#${number}`}</ExternalLink>;
}

function EpicRow({ repo, epic }: { repo: Repo; epic: Epic }): VNode {
    return (
        <li>
            <IssueNumber repo={repo} number={epic.number} /> {epic.title} <span class={epic.open ? "rd-features__open" : "rd-features__muted"}>{epic.open ? "Open" : "Closed"}</span>
        </li>
    );
}

const epicRows = (repo: Repo, epics: Epic[]): VNode[] => epics.map((epic) => <EpicRow key={epic.number} repo={repo} epic={epic} />);

function Matches({ graph, query, onSelect }: PanelProps): VNode {
    const found = searchItems(graph, query);
    if (found.length === 0) {
        return <p class="rd-features__muted">Nothing matches.</p>;
    }
    return (
        <Section title={`${found.length} ${found.length === 1 ? "match" : "matches"}`}>
            {found.map(({ node, links }) => (
                <Row key={node.id} node={node} note={count(links, "link")} onSelect={onSelect} />
            ))}
        </Section>
    );
}

function AllItems({ graph, onSelect }: PanelProps): VNode {
    return (
        <>
            <p class="rd-features__muted">Select an item or a link to see the epics behind it. Drag to move, scroll to zoom.</p>
            {(["feature", "concept"] as const).map((type) => {
                const list = ranked(graph, type);
                return (
                    <Section key={type} title={`${KIND[type]}s (${list.length})`} empty="None.">
                        {list.map(({ node, links }) => (
                            <Row key={node.id} node={node} note={count(links, "link")} onSelect={onSelect} />
                        ))}
                    </Section>
                );
            })}
        </>
    );
}

function Item({ repo, graph, node, onSelect }: PanelProps & { node: FeatureNode }): VNode {
    const { byEpics, touching } = linkedTo(graph, node.id);
    const epics: Epic[] = epicsOf(graph, node);
    const history = historyOf(node);
    return (
        <>
            <h2 class="rd-text-title">{node.title}</h2>
            <p class="rd-features__muted">
                {`${KIND[node.type]} · `}
                {node.type === "concept" ? (
                    <ExternalLink href={conceptUrl(repo, graph.commit, node.id)}>Concept page</ExternalLink>
                ) : (
                    node.number !== undefined && <IssueNumber repo={repo} number={node.number} />
                )}
            </p>
            {node.summary && <p>{node.summary}</p>}
            {node.aliases.length > 0 && <p class="rd-features__muted">{`Also called: ${node.aliases.join(", ")}`}</p>}
            <Section title={`${node.type === "feature" ? "Concepts" : "Features"} (${byEpics.length})`} empty="No epic links this to any.">
                {byEpics.map((linked) => (
                    <Row key={linked.node.id} node={linked.node} note={count(linked.epics, "epic")} onSelect={onSelect} />
                ))}
            </Section>
            {node.type === "concept" && (
                <Section title={`Linked concepts (${touching.length})`} empty="None.">
                    {touching.map((linked) => (
                        <Row key={linked.node.id} node={linked.node} note={count(linked.links, "link")} onSelect={onSelect} />
                    ))}
                </Section>
            )}
            <Section title={`Epics (${epics.length}, ${epics.filter((e) => e.open).length} open)`} empty="No epics.">
                {epicRows(repo, epics)}
            </Section>
            {node.type === "concept" && (
                <section>
                    <h3 class="rd-text-body-strong">{`Decision history (${history.length})`}</h3>
                    {history.length === 0 && <p class="rd-features__muted">None.</p>}
                    {history.map((entry) => (
                        // Keyed by item too, so another concept's entries start closed.
                        <details key={`${node.id} ${entry.date} ${entry.title}`}>
                            <summary>{`${entry.date} · ${entry.title}`}</summary>
                            <p>
                                {entry.text}
                                {entry.issues.map((number) => (
                                    <>
                                        {" "}
                                        <IssueNumber key={number} repo={repo} number={number} />
                                    </>
                                ))}
                            </p>
                        </details>
                    ))}
                </section>
            )}
        </>
    );
}

// Which concept page lists the other, or that both do.
function Listed({ repo, graph, ends }: { repo: Repo; graph: FeatureGraph; ends: Link["ends"] }): VNode {
    const pages: FeatureNode[] = listingPages(ends);
    const page = (node: FeatureNode): VNode => <ExternalLink href={conceptUrl(repo, graph.commit, node.id)}>{node.title}</ExternalLink>;
    const first: FeatureNode = pages[0] ?? ends[0];
    const second: FeatureNode = first === ends[0] ? ends[1] : ends[0];
    return pages.length > 1 ? (
        <p>
            The pages of {page(first)} and {page(second)} list each other.
        </p>
    ) : (
        <p>
            The page of {page(first)} lists {page(second)}.
        </p>
    );
}

function LinkDetails({ repo, graph, link, onSelect }: PanelProps & { link: Link }): VNode {
    return (
        <>
            <Section title="Link between">
                {link.ends.map((node) => (
                    <Row key={node.id} node={node} note={node.type} onSelect={onSelect} />
                ))}
            </Section>
            {link.epics ? <Section title={count(link.epics.length, "epic")}>{epicRows(repo, link.epics)}</Section> : <Listed repo={repo} graph={graph} ends={link.ends} />}
        </>
    );
}

export function FeaturePanel(props: PanelProps): VNode {
    const { graph, selection, onSelect, query, onQuery } = props;
    const searching: boolean = query.trim() !== "";
    const panel = useRef<HTMLElement>(null);
    // Each newly selected item is read from its top.
    useLayoutEffect(() => {
        if (panel.current) {
            panel.current.scrollTop = 0;
        }
    }, [selection]);
    const node: FeatureNode | undefined = selection?.type === "node" ? graph.nodes.find((n) => n.id === selection.id) : undefined;
    const link: Link | null = selection?.type === "link" ? linkBetween(graph, selection.s, selection.t) : null;
    return (
        <aside ref={panel} class="rd-features__panel" aria-label="Details">
            <input
                type="search"
                class="rd-input rd-features__search"
                placeholder="Search names and aliases"
                aria-label="Search names and aliases"
                value={query}
                onInput={(e) => onQuery((e.currentTarget as HTMLInputElement).value)}
            />
            {searching ? (
                <Matches {...props} />
            ) : (
                <>
                    {(node || link) && (
                        <button type="button" class="rd-btn rd-btn--sm" onClick={() => onSelect(null)}>
                            Show all items
                        </button>
                    )}
                    {node ? <Item {...props} node={node} /> : link ? <LinkDetails {...props} link={link} /> : <AllItems {...props} />}
                </>
            )}
        </aside>
    );
}
