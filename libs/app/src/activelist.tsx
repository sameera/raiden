// The Active Sprint list (epic #363, stories #385 and #386): each issue under its epic with a status
// badge and the latest saved update. The engineer's words show as plain text, exactly as saved. "No updates yet" shows only
// after a successful read (D7), and never for an issue whose repository refused the person (epic #393, D4).
// An issue under an epic is never asked for an update: the epic's heading asks for all of them (epic #408, D3).
// A carried issue says which sprint it came from, on its row or its heading (epic #414, D7).
import type { VNode } from "preact";
import { useState } from "preact/hooks";
import { badgeOf, type Badge, type ClosingPull } from "./activebadges.ts";
import { carriedFrom, groupByEpic, pickUpdate, splitCarried, type EpicGroup, type GroupPick } from "./activegroups.ts";
import type { LiveIssue } from "./backlogload.ts";
import type { Sprint } from "./groomingsync.ts";
import { LiveRef } from "./livebacklog.tsx";
import type { Repo } from "./repo.tsx";
import { NOT_SHOWN, type IssueUpdates, type SprintUpdates, type UpdateDay, type UpdateEntry } from "./updatesread.ts";

// A calendar date as "Dec 4".
export function shortDate(date: string): string {
    return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

function savedLabel(entry: UpdateEntry, day: string): string {
    return entry.savedAt
        ? new Date(entry.savedAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
        : shortDate(entry.savedDay ?? day);
}

function savedTime(entry: UpdateEntry, day: string): number {
    if (entry.savedAt) {
        return Date.parse(entry.savedAt);
    }
    return new Date((entry.savedDay ?? day) + "T24:00:00").getTime();
}

// Step through local midnights so weekend boundaries follow daylight saving changes.
export function stale(since: number, now: number): boolean {
    let remaining = 26 * 60 * 60 * 1000;
    while (since < now) {
        const next = new Date(since);
        const weekday = next.getDay();
        next.setHours(24, 0, 0, 0);
        const end = Math.min(next.getTime(), now);
        if (weekday !== 0 && weekday !== 6) {
            remaining -= end - since;
            if (remaining < 0) {
                return true;
            }
        }
        since = end;
    }
    return false;
}

// The engineer's name, the two marks and the words of one update.
function Entry({ entry, about }: { entry: UpdateEntry; about?: string }): VNode {
    return (
        <div class="rd-active__entry">
            <div class="rd-active__meta rd-text-small">
                {about !== undefined && <span>{about}</span>}
                <span class="rd-active__who">{entry.login}</span>
                {entry.blocked && <span class="rd-active__blocked">Blocked</span>}
                {entry.noChange && <span>No change</span>}
            </div>
            {entry.words !== "" && <p class="rd-active__words">{entry.words}</p>}
        </div>
    );
}

const BADGE_PILL: Record<Badge, string> = {
    "To do": "",
    "Needs design": "rd-pill--attention",
    "In progress": "rd-pill--brand",
    "In review": "rd-pill--success",
    Done: "rd-pill--done",
};

// Null while the pull requests load; "unread" when they could not be read.
export type Pulls = Map<string, ClosingPull[]> | "unread" | null;

// The issue's one status badge. A closed issue needs no pull request to read Done.
function Status({ issue, pulls }: { issue: LiveIssue; pulls: Pulls }): VNode {
    if (pulls === null && issue.state !== "CLOSED") {
        return <span class="rd-active__none rd-text-small">Loading status…</span>;
    }
    const badge: Badge = badgeOf(issue, pulls === null || pulls === "unread" ? [] : (pulls.get(issue.id) ?? []));
    return <span class={`rd-pill ${BADGE_PILL[badge]} rd-active__badge`}>{badge}</span>;
}

function Day({ update, label }: { update: UpdateDay; label?: string }): VNode {
    return (
        <>
            {label && <div class="rd-active__day rd-text-small">{label}</div>}
            {update.entries.map((entry, at) => (
                <Entry key={at} entry={entry} about={savedLabel(entry, update.day)} />
            ))}
        </>
    );
}

function NoUpdate({ notShown }: { notShown: boolean }): VNode {
    return <p class="rd-active__none rd-text-small">{notShown ? "Updates are not shown" : "No updates yet"}</p>;
}

// An issue's latest day, with the last change under it when the latest day reports none (D9). `asked`
// is false for an issue under an epic, which shows neither a missing nor a late message (epic #408, D3).
function Updates({ issue, update, asked = true }: { issue: LiveIssue; update: IssueUpdates | typeof NOT_SHOWN | undefined; asked?: boolean }): VNode | null {
    if (!update || update === NOT_SHOWN) {
        return update === NOT_SHOWN || asked ? <NoUpdate notShown={update === NOT_SHOWN} /> : null;
    }
    const latest = update.entries.reduce((a, b) => savedTime(b, update.day) > savedTime(a, update.day) ? b : a);
    const overdue = asked && issue.state === "OPEN" && stale(savedTime(latest, update.day), Date.now());
    return (
        <>
            {overdue && <div class="rd-active__blocked rd-text-small">No updates since {savedLabel(latest, update.day)}</div>}
            <Day update={update} label={overdue ? "Last update" : undefined} />
            {update.entries.every((e) => e.noChange) &&
                (update.lastChange ? (
                    <div class="rd-active__last">
                        <Day update={update.lastChange} label="Last change" />
                    </div>
                ) : (
                    <p class="rd-active__none rd-text-small">No change has been reported</p>
                ))}
        </>
    );
}

// A collapsed group's one story update. With none to show, it says only that some are not shown.
function Pick({ rows, updates }: { rows: LiveIssue[]; updates: SprintUpdates }): VNode | null {
    const pick: GroupPick | null = pickUpdate(rows, updates);
    if (!pick && !rows.some((r) => updates.get(r.id) === NOT_SHOWN)) {
        return null;
    }
    return (
        <div class="rd-active__pick">
            {pick ? <Entry entry={pick.entry} about={`#${pick.issue.number} · ${savedLabel(pick.entry, pick.day)}`} /> : <NoUpdate notShown />}
        </div>
    );
}

// Words rather than a pill: being late is not a status. Nothing for an issue that is not carried.
function Carried({ sprint }: { sprint: string | undefined }): VNode | null {
    return sprint === undefined ? null : <span class="rd-active__carried rd-text-small">Carried over from {sprint}</span>;
}

// `updates` is null while they load and when they could not be read; nothing is said about them then.
// `carried` names the sprint of each carried issue. `heading`
// is the level of an epic's heading: one lower under All Projects, below the project's (epic #458),
// and one lower again in the carry-over section. `listed` holds the whole page's listed issues, when `issues` is only a
// part of them. `elsewhere` holds the headings whose updates another list shows.
export function ActiveList({ issues, above, carried = new Map(), elsewhere = new Set(), listed, updates, pulls, current, heading: Heading = "h2" }: { issues: LiveIssue[]; above: LiveIssue[]; carried?: Map<string, string>; elsewhere?: Set<string>; listed?: Set<string>; updates: SprintUpdates | null; pulls: Pulls; current: Repo | null; heading?: "h2" | "h3" | "h4" }): VNode {
    // Groups start open on each visit (D5).
    const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
    const toggle = (id: string): void =>
        setCollapsed((previous) => {
            const next: Set<string> = new Set(previous);
            if (!next.delete(id)) {
                next.add(id);
            }
            return next;
        });
    const groups = groupByEpic(issues, above, pulls instanceof Map ? pulls : undefined);
    const pendingUpdates = new Set(listed ?? issues.map((issue) => issue.id));
    return (
        <ul class="rd-lb-list">
            {groups.map((group: EpicGroup, index) => {
                const initiative = group.initiative;
                const showHeader = initiative && groups[index - 1]?.initiative?.id !== initiative.id;
                const epic: LiveIssue | null = group.epic;
                // Only an epic group with rows can be collapsed (D10).
                const foldable: boolean = epic !== null && group.rows.length > 0;
                const folded: boolean = epic !== null && collapsed.has(epic.id);
                return (
                    <li class="rd-active__group" key={epic?.id ?? "none"} data-epic={epic?.number ?? "none"}>
                        {showHeader && (
                            <div class="rd-lb-head rd-text-small">
                                <span class="rd-lb-crumb">
                                    <LiveRef issue={initiative} current={current} closed={initiative.state === "CLOSED"} separateIcon />
                                    <Carried sprint={carried.get(initiative.id)} />
                                </span>
                                {updates && !elsewhere.has(initiative.id) && pendingUpdates.delete(initiative.id) && (
                                    <Updates issue={initiative} update={updates.get(initiative.id)} />
                                )}
                            </div>
                        )}
                        <div class="rd-bl-row rd-active__head">
                            {foldable ? (
                                <button type="button" class="rd-lb-toggle" aria-label={`${folded ? "Expand" : "Collapse"} epic #${epic!.number}`} aria-expanded={!folded} onClick={() => toggle(epic!.id)}>
                                    {folded ? "▸" : "▾"}
                                </button>
                            ) : (
                                <span class="rd-lb-toggle-space" aria-hidden="true" />
                            )}
                            <Heading class="rd-active__name rd-text-body-strong">
                                {epic ? <LiveRef issue={epic} current={current} closed={epic.state === "CLOSED"} /> : "Issues with no epic"}
                            </Heading>
                            {epic && <Carried sprint={carried.get(epic.id)} />}
                            {epic && <Status issue={epic} pulls={pulls} />}
                        </div>
                        {epic && updates && !elsewhere.has(epic.id) && (
                            <div class="rd-active__own">
                                <Updates issue={epic} update={updates.get(epic.id)} />
                            </div>
                        )}
                        {folded ? (
                            updates && <Pick rows={group.rows} updates={updates} />
                        ) : (
                            <ul class="rd-lb-list">
                                {group.rows.map((issue) => (
                                    <li class="rd-lb-row rd-active__row" key={issue.id} data-num={issue.number}>
                                        <div class="rd-bl-row">
                                            <LiveRef issue={issue} current={current} closed={issue.state === "CLOSED"} />
                                            <Carried sprint={carried.get(issue.id)} />
                                            <Status issue={issue} pulls={pulls} />
                                        </div>
                                        {updates && (!epic || updates.has(issue.id)) && (
                                            <div class="rd-active__update">
                                                <Updates issue={issue} update={updates.get(issue.id)} asked={!epic} />
                                            </div>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </li>
                );
            })}
        </ul>
    );
}

// The page's list in two places (epic #472, story #473): the carried issues in a section of their own,
// above the current sprint's. Each place groups its issues by epic, reading the chains through the
// other's. A heading in both shows its updates among the current issues only. `heading` is the level
// of the current issues' epic headings and of the section's own (story #474).
export function CarrySplitList({ issues, above, placed, today, updates, pulls, current, heading: Heading = "h2" }: { issues: LiveIssue[]; above: LiveIssue[]; placed: Map<string, Sprint>; today: string; updates: SprintUpdates | null; pulls: Pulls; current: Repo | null; heading?: "h2" | "h3" }): VNode {
    const split = splitCarried(issues, placed, today);
    const carried: Map<string, string> = carriedFrom(issues, placed, today);
    const listed: Set<string> = new Set(issues.map((issue) => issue.id));
    const aboveCurrent: LiveIssue[] = [...above, ...split.carried];
    const headedBelow: Set<string> = new Set(
        groupByEpic(split.current, aboveCurrent).flatMap((group) => [group.epic, group.initiative].flatMap((heading) => (heading ? [heading.id] : []))),
    );
    return (
        <>
            {split.carried.length > 0 && (
                <section class="rd-active__carry" aria-label="Carried over from ended sprints">
                    <Heading class="rd-active__carry-head rd-text-axis">Carried over</Heading>
                    <ActiveList issues={split.carried} above={[...above, ...split.current]} carried={carried} listed={listed} elsewhere={headedBelow} updates={updates} pulls={pulls} current={current} heading={Heading === "h2" ? "h3" : "h4"} />
                </section>
            )}
            {split.current.length > 0 && <ActiveList issues={split.current} above={aboveCurrent} carried={carried} listed={listed} updates={updates} pulls={pulls} current={current} heading={Heading} />}
        </>
    );
}
