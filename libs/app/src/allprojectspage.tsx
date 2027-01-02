// The All Projects view on Grooming (D2). Story #339 loads the data; story #340 draws the sprint
// bands, grouped by origin; story #341 adds the backlog, grouped by origin. The view shows once every
// repository has answered, with a "loaded N of M" count until then, and it saves no copy (D10).
// Editors can reorder and move issues within one origin.
import { createContext, type VNode } from "preact";
import { useContext, useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { GitHubGateway } from "./gateway.ts";
import type { Repo } from "./repo.tsx";
import { Eyebrow } from "./eyebrow.tsx";
import { ProjectMoves, type OriginMoves, type Session } from "./allprojectsmoves.tsx";
import { dropAllowed } from "./carryover.ts";
import { createLimiter } from "./subtree.ts";
import { blockOf, gapAt, headerBlock, placeAtGap } from "./backloglist.ts";
import { MOVE_MARKER, onlyMarker, SAVE_LIMIT } from "./moves.ts";
import { BandRows, bandItems } from "./bandrows.tsx";
import { SideSheetLayout, useSheetLayout } from "./sheetlayout.tsx";
import { BandFilterMenu, DEFAULT_BAND_FILTERS, formatDate, type BandFilters } from "./bands.tsx";
import { allBands, backlogGroups, filterBands, type AllBands, type BandGroup, type DateBand } from "./allprojectsbands.ts";
import { SheetScope, type IssueSprintData } from "./issuesheet.tsx";
import { WithRepo } from "./repo.tsx";
import { localToday } from "./progress.ts";
import { defaultReads, findRepositories, loadRepositories, NOTHING_LOADED, type Loaded, type Origin, type Reads } from "./allprojectsload.ts";

export const NO_SPRINTS_MESSAGE: string = "No repository has sprints in Raiden yet. Open a repository that has sprints in Grooming first.";

// The count, the failure note and the failed search, as both All Projects pages show them (epic #458, D2).
export function LoadCount({ loaded, total }: { loaded: number; total: number }): VNode {
    return (
        <p class="rd-groom-note" role="status">
            Loaded {loaded} of {total}
        </p>
    );
}

export function SearchFailed({ onRetry }: { onRetry: () => void }): VNode {
    return (
        <p class="rd-groom-note" role="alert">
            Raiden could not look for your repositories. <button type="button" class="rd-btn" onClick={onRetry}>Try again</button>
        </p>
    );
}

export function FailedNote({ failed, retrying, onRetry }: { failed: Repo[]; retrying: boolean; onRetry: () => void }): VNode | null {
    return failed.length === 0 ? null : (
        <p class="rd-groom-note" role="alert">
            Could not load {failed.map((r) => `${r.owner}/${r.name}`).join(", ")}.{" "}
            <button type="button" class="rd-btn" disabled={retrying} onClick={onRetry}>Try again</button>
        </p>
    );
}

export type AllState =
    | { status: "waiting" }
    | { status: "failed" }
    | { status: "empty" }
    | { status: "loading"; loaded: number; total: number }
    | { status: "ready"; origins: Origin[]; failed: Repo[]; retrying: boolean };

interface AllControl {
    state: AllState;
    // Reloads the whole view after a failed discovery.
    retryAll: () => void;
    // Reloads only the repositories that failed.
    retryFailed: () => void;
}

// Waits for the complete reachable list, finds the repositories with sprint records, then loads
// them. An answer for an earlier person or list never shows (D4, D10).
export function useAllProjectsLoad(gateway: GitHubGateway | undefined, login: string | undefined, reachable: Repo[], complete: boolean, reads: Reads = defaultReads): AllControl {
    const [state, setState] = useState<AllState>({ status: "waiting" });
    const [attempt, setAttempt] = useState<number>(0);
    const loaded = useRef<Loaded>(NOTHING_LOADED);
    const run = useRef<number>(0);
    const listKey: string = JSON.stringify(reachable.map((r) => `${r.owner}/${r.name}`));
    useEffect(() => {
        const mine: number = ++run.current;
        loaded.current = NOTHING_LOADED;
        if (!gateway || !login || !complete) {
            setState({ status: "waiting" });
            return;
        }
        setState({ status: "waiting" });
        void (async () => {
            const found = await findRepositories(gateway, reachable);
            if (run.current !== mine) {
                return;
            }
            if (!found.ok) {
                setState({ status: "failed" });
                return;
            }
            if (found.repos.length === 0) {
                setState({ status: "empty" });
                return;
            }
            setState({ status: "loading", loaded: 0, total: found.repos.length });
            const result: Loaded = await loadRepositories(gateway, found.repos, NOTHING_LOADED, (n, total) => {
                if (run.current === mine) {
                    setState({ status: "loading", loaded: n, total });
                }
            }, reads);
            if (run.current !== mine) {
                return;
            }
            loaded.current = result;
            // Every repository was refused or showed no sprint: nothing is included.
            setState(
                result.origins.length === 0 && result.failed.length === 0
                    ? { status: "empty" }
                    : { status: "ready", origins: result.origins, failed: result.failed, retrying: false },
            );
        })();
        return () => {
            run.current++;
        };
    }, [gateway, login, complete, listKey, attempt]);
    const retryFailed = (): void => {
        const failed: Repo[] = loaded.current.failed;
        if (!gateway || failed.length === 0) {
            return;
        }
        const mine: number = ++run.current;
        setState((s) => (s.status === "ready" ? { ...s, retrying: true } : s));
        void loadRepositories(gateway, failed, loaded.current, undefined, reads).then((result: Loaded) => {
            if (run.current !== mine) {
                return;
            }
            loaded.current = result;
            setState({ status: "ready", origins: result.origins, failed: result.failed, retrying: false });
        });
    };
    return { state, retryAll: () => setAttempt((n) => n + 1), retryFailed };
}

interface PageProps {
    watchPerson?: Session["watchPerson"];
    gateway?: GitHubGateway;
    login?: string;
    reachable?: Repo[];
    complete?: boolean;
    // The per-repository reads. Only a test passes its own.
    reads?: Reads;
    // The band filters Grooming stores, and where a change goes to be remembered (epic #324).
    bandFilters?: BandFilters;
    onBandFilters?: (value: BandFilters) => void;
    // The side sheet's width, shared with the single-repository page, and where a change goes.
    sheetWidth?: number;
    onSheetWidth?: (value: number, final: boolean) => void;
}

export const FILTER_HINT: string = "Searches loaded issues only. Pick a repository to find closed issues.";

// The sheet's read-only sprint data for one origin: its issues, sprint bands and sync, with no edit
// (341:AC3, G17, G18). Held per origin, so a group's sheet scope keeps one identity.
const sheetData: WeakMap<Origin, IssueSprintData> = new WeakMap();
function originSheetData(origin: Origin): IssueSprintData {
    let data: IssueSprintData | undefined = sheetData.get(origin);
    if (!data) {
        data = { issues: origin.issues, assigned: origin.bands, sync: origin.sync, mayEdit: false, onMoved: () => undefined };
        sheetData.set(origin, data);
    }
    return data;
}

interface Drag {
    origin: string;
    band: string | null;
    id: string;
    items: ReturnType<typeof bandItems>;
    block: string[];
    header: boolean;
}

const DragContext = createContext<{
    projects: Map<string, OriginMoves>;
    drag: { current: Drag | null };
} | null>(null);

// The ungrouped part of the Backlog also accepts moves, including the first unplanned issue.
function transfer(event: DragEvent, source: Drag, project: OriginMoves, band: string | null): boolean {
    if (!onlyMarker(event.dataTransfer) || !project.origin.sync.mayEdit || project.origin.bands.get(source.id) !== source.band) return false;
    if (event.type === "drop") {
        if (event.dataTransfer?.getData(MOVE_MARKER) !== source.id) return false;
        if (source.header) project.move(source.id, band, source.block, source.items.map((item) => item.issue.id));
        else project.move(source.id, band);
    }
    event.preventDefault();
    return true;
}

function Group({ origin, sprint, filter }: { origin: Origin; sprint?: BandGroup["sprint"]; filter: string }): VNode {
    const { projects, drag } = useContext(DragContext)!;
    const project = projects.get(origin.key);
    const band = sprint?.id ?? null;
    const order = project?.order(band ?? "") ?? origin.sync.orders.get(band ?? "") ?? null;
    const [expanded, setExpanded] = useState(true);
    const [over, setOver] = useState(false);
    const [mark, setMark] = useState<string | null>();
    const start = (id: string | null, header?: string[]): void => {
        setMark(undefined);
        if (id === null) {
            drag.current = null;
            return;
        }
        const items = bandItems(origin.issues, origin.bands, band, order);
        drag.current = { origin: origin.key, band, id, items, header: !!header, block: header ? headerBlock(items, header) : blockOf(items, id) };
    };
    const save = (ids: string[]): void => {
        project?.save(band ?? "", ids);
    };
    const point = (event: DragEvent): void => {
        const source = drag.current;
        if (!source || !project || source.origin !== origin.key || !origin.sync.mayEdit || !onlyMarker(event.dataTransfer)) return;
        if (source.band !== band) {
            if (sprint && !dropAllowed(sprint, source.band, localToday())) return;
            if (transfer(event, source, project, band)) {
                setOver(event.type === "dragover");
                if (event.type === "drop") start(null);
            }
            return;
        }
        const drop = event.type === "drop";
        if (drop && event.dataTransfer?.getData(MOVE_MARKER) !== source.id) return;
        const rows = Array.from((event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('.rd-lb-head[data-collapsed="true"], .rd-lb-row'));
        const shown = rows.map((row) => row.dataset.id ?? row.dataset.first!);
        const index = gapAt(rows.map((row) => {
            const box = row.getBoundingClientRect();
            return box.top + box.height / 2;
        }), event.clientY);
        const before = shown[index] ?? null;
        const placement = placeAtGap(source.items, source.block, before, shown);
        if (drop) start(null);
        if (placement.kind === "refused") {
            setMark(undefined);
            return;
        }
        event.preventDefault();
        if (!drop) setMark(before);
        else project.reorder(source.id, band, source.header, placement);
    };
    return (
        <div class={`rd-all-group${over ? " is-over" : ""}`} data-group={sprint ? origin.key : undefined} data-sprint={band ?? undefined}
            data-backlog-group={sprint ? undefined : origin.key} role="group" aria-label={sprint ? `${origin.name}, ${sprint.name}` : origin.name}
            onDragOver={point} onDrop={point} onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                    setMark(undefined);
                    setOver(false);
                }
            }}>
            <h3 class="rd-all-group__head rd-text-axis">
                <button type="button" class="rd-all-group__toggle" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                    <span class="rd-all-group__origin">{origin.name}</span>
                    {sprint && <> <span class="rd-all-group__sprint">{sprint.name}</span></>}
                </button>
            </h3>
            <div hidden={!expanded}>
                <WithRepo repo={origin.lead}>
                    <SheetScope repo={origin.lead} sprintData={originSheetData(origin)}>
                        <BandRows issues={origin.issues} band={band} assigned={origin.bands} filter={filter} order={order} current={origin.lead}
                            onDragRow={origin.sync.mayEdit ? start : undefined} onOrder={origin.sync.mayEdit ? save : undefined} mark={mark} />
                    </SheetScope>
                </WithRepo>
            </div>
        </div>
    );
}

// The issues with no sprint, one group per origin, each headed by the origin's name (G15). The rows
// sit in the origin's scope, as in a band group, with ordering scoped to that group.
// It fills the side sheet, which the single-repository page uses too (epic #312).
function Backlog({ origins, filter }: { origins: Origin[]; filter: string }): VNode {
    const shown: Origin[] = backlogGroups(origins, filter);
    return (
        <div class="rd-all-backlog" data-backlog="">
            {shown.length === 0 && (
                <p class="rd-sheet__empty rd-text-small">
                    {backlogGroups(origins, "").length === 0 ? "There are no unplanned issues." : "No unplanned issue matches the filter."}
                </p>
            )}
            {shown.map((origin: Origin) => (
                <Group key={origin.key} origin={origin} filter={filter} />
            ))}
        </div>
    );
}

function Bands({ origins, filters, filter }: { origins: AllBands | null; filters: BandFilters; filter: string }): VNode | null {
    if (origins === null) {
        return null;
    }
    const shown: AllBands = filterBands(origins, filter);
    return (
        <div class="rd-all-bands">
            {shown.carried.length > 0 && (
                <section class="rd-all-band rd-all-band--carry" data-carry="" aria-label="Carried over from ended sprints">
                    <h2 class="rd-all-band__head rd-text-axis">Carried over</h2>
                    {shown.carried.map((g: BandGroup) => (
                        <Group key={`c:${g.origin.key}:${g.sprint.id}`} origin={g.origin} sprint={g.sprint} filter={filter} />
                    ))}
                </section>
            )}
            {shown.bands.map((band: DateBand) => (
                <section class="rd-all-band" key={`${band.start}|${band.end}`} data-dates={`${band.start}|${band.end}`} aria-label={`${formatDate(band.start)} – ${formatDate(band.end)}`}>
                    <h2 class="rd-all-band__head rd-text-axis">
                        <span class="rd-band__dates rd-text-small">{`${formatDate(band.start)} – ${formatDate(band.end)}`}</span>
                    </h2>
                    {band.groups.map((g: BandGroup) => (
                        <Group key={`${g.origin.key}:${g.sprint.id}`} origin={g.origin} sprint={g.sprint} filter={filter} />
                    ))}
                </section>
            ))}
        </div>
    );
}

interface BodyProps extends Session {
    origins: Origin[];
    filters: BandFilters;
    filter: string;
    sheetWidth?: number;
    onSheetWidth?: (value: number, final: boolean) => void;
}

// The bands beside the backlog's side sheet. It mounts once the data is ready, so the layout measures
// the body it renders.
function Body({ gateway, login, watchPerson, origins, filters, filter, sheetWidth, onSheetWidth }: BodyProps): VNode {
    const layout = useSheetLayout(sheetWidth);
    const limiter = useMemo(() => createLimiter(SAVE_LIMIT), []);
    const drag = useRef<Drag | null>(null);
    const [projects, setProjects] = useState(new Map<string, OriginMoves>());
    const shown = useMemo(() => origins.map((o) => projects.get(o.key)?.origin ?? o), [origins, projects]);
    const bands = useMemo(() => allBands(shown, filters, localToday()), [shown, filters]);
    const backlog = (event: DragEvent): void => {
        if ((event.target as Element).closest("[data-backlog-group]")) return;
        const source = drag.current;
        if (!source || source.band === null) return;
        const project = projects.get(source.origin);
        if (project && transfer(event, source, project, null) && event.type === "drop") drag.current = null;
    };
    return (
        <DragContext.Provider value={{ projects, drag }}>
            {origins.map((origin) => (
                <ProjectMoves key={JSON.stringify([origin.key, origin.lead.owner, origin.lead.name])} origin={origin} login={login} gateway={gateway} watchPerson={watchPerson} limiter={limiter}
                    publish={(moves) => setProjects((old) => new Map(old).set(origin.key, moves))} />
            ))}
            <SideSheetLayout
                handlers={{ onDragOver: backlog, onDrop: backlog }}
                layout={layout}
                showSheet
                onSheetWidth={onSheetWidth}
                title="Backlog"
                label="Backlog"
                dividerLabel="Resize backlog"
                bands={<Bands origins={bands} filters={filters} filter={filter} />}
                sheet={<Backlog origins={shown} filter={filter} />}
            />
        </DragContext.Provider>
    );
}

export function AllProjectsPage({ gateway, login, watchPerson, reachable = [], complete = false, reads, bandFilters: initialFilters, onBandFilters, sheetWidth, onSheetWidth }: PageProps): VNode {
    const { state, retryAll, retryFailed } = useAllProjectsLoad(gateway, login, reachable, complete, reads);
    const [filter, setFilter] = useState<string>("");
    const [filters, setFilters] = useState<BandFilters>(initialFilters ?? DEFAULT_BAND_FILTERS);
    return (
        <section class="rd-page rd-groom rd-groom--bands" data-page="all-projects" aria-labelledby="rd-page-all-projects">
            <Eyebrow name="Grooming" />
            <h1 class="rd-text-view-title" id="rd-page-all-projects">All Projects</h1>
            {state.status === "waiting" && <p class="rd-groom-note" role="status">Loading repositories</p>}
            {state.status === "failed" && <SearchFailed onRetry={retryAll} />}
            {state.status === "empty" && <p class="rd-groom-note" role="note">{NO_SPRINTS_MESSAGE}</p>}
            {state.status === "loading" && <LoadCount loaded={state.loaded} total={state.total} />}
            {state.status === "ready" && (
                <>
                    <FailedNote failed={state.failed} retrying={state.retrying} onRetry={retryFailed} />
                    <ul class="rd-all-origins rd-text-small" aria-label="Origins">
                        {state.origins.map((o) => (
                            <li key={o.key} data-origin={o.key}>{o.name}</li>
                        ))}
                    </ul>
                    <div class="rd-bands__tools">
                        <input
                            class="rd-input"
                            type="search"
                            aria-label="Filter issues"
                            aria-describedby="rd-all-filter-hint"
                            placeholder="Filter loaded issues by title or number"
                            value={filter}
                            onInput={(e) => setFilter((e.currentTarget as HTMLInputElement).value)}
                        />
                        <BandFilterMenu
                            filters={filters}
                            onChange={(value: BandFilters) => {
                                setFilters(value);
                                onBandFilters?.(value);
                            }}
                        />
                    </div>
                    <p class="rd-all-hint rd-text-small" id="rd-all-filter-hint">{FILTER_HINT}</p>
                    <Body key={login} gateway={gateway!} login={login!} watchPerson={watchPerson} origins={state.origins} filters={filters} filter={filter} sheetWidth={sheetWidth} onSheetWidth={onSheetWidth} />
                </>
            )}
        </section>
    );
}
