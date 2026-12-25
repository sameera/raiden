// The chart of the History tab (epic #364, story #397): each engineer's % remaining on the sprint's
// weekdays, drawn by hand from design-system tokens (D11). It is one Tab stop; Left and Right, or
// the pointer, choose a day, and the text under it names that day's values (D12).
import type { VNode } from "preact";
import { useState } from "preact/hooks";
import { readingStart, type Chart, type ChartLine, type ChartPoint, type EtaLine } from "./chart.ts";
import { formatDate } from "./history.ts";

const WIDTH: number = 320;
const HEIGHT: number = 160;
const LEFT: number = 34;
const RIGHT: number = 310;
const TOP: number = 10;
const BOTTOM: number = 136;
const MOST_TICKS: number = 12;

const SHAPES: string[] = ["circle", "square", "triangle", "diamond", "plus", "bar"];

const y = (value: number): number => BOTTOM - (value / 100) * (BOTTOM - TOP);

// An engineer's marker: a shape, filled for the first six engineers and hollow for the next.
function Marker({ series, x, at }: { series: number; x: number; at: number }): VNode {
    const shape: string = SHAPES[series % SHAPES.length]!;
    const props = {
        class: `rd-history__marker${Math.floor(series / SHAPES.length) % 2 === 1 ? " rd-history__marker--hollow" : ""}`,
        "data-shape": shape,
        "data-series": String(series % SHAPES.length),
    };
    if (shape === "circle") {
        return <circle {...props} cx={x} cy={at} r="3.5" />;
    }
    const paths: Record<string, string> = {
        square: "M-3 -3h6v6h-6z",
        triangle: "M0 -4L4 3H-4z",
        diamond: "M0 -4.5L4.5 0L0 4.5L-4.5 0z",
        plus: "M-1.5 -4h3v2.5h2.5v3h-2.5v2.5h-3v-2.5h-2.5v-3h2.5z",
        bar: "M-4.5 -2h9v4h-9z",
    };
    return <path {...props} d={paths[shape]} transform={`translate(${x} ${at})`} />;
}

const seriesClass = (series: number): string => `rd-history__series--${series % SHAPES.length}`;

export function HistoryChart({ chart, today }: { chart: Chart; today: string }): VNode {
    const [chosen, setChosen] = useState<number | null>(null);
    const count: number = chart.days.length;
    const day: number = Math.min(chosen ?? readingStart(chart), count - 1);
    const step: number = count > 1 ? (RIGHT - LEFT) / (count - 1) : RIGHT - LEFT;
    const x = (at: number): number => (count > 1 ? LEFT + at * step : (LEFT + RIGHT) / 2);
    const series = (engineer: number): number => chart.engineers.findIndex((e) => e.engineer === engineer);
    const every: number = Math.ceil(count / MOST_TICKS);
    const onKeyDown = (e: KeyboardEvent): void => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") {
            return;
        }
        e.preventDefault();
        setChosen(Math.max(0, Math.min(count - 1, day + (e.key === "ArrowLeft" ? -1 : 1))));
    };
    const values: { login: string; engineer: number; text: string; point: ChartPoint }[] = chart.engineers.flatMap(({ engineer, login }) =>
        chart.lines.flatMap((line: ChartLine) => {
            const point: ChartPoint | undefined = line.engineer === engineer ? line.points.find((p) => p.at === day) : undefined;
            return point ? [{ engineer, login, text: line.text, point }] : [];
        }),
    );
    return (
        <section class="rd-history__chart" aria-labelledby="rd-history-chart-heading">
            <h3 id="rd-history-chart-heading" class="rd-history__heading">% remaining</h3>
            <ul class="rd-history__legend rd-text-small">
                {chart.engineers.map((e, i) => (
                    <li key={e.engineer} class={seriesClass(i)}>
                        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                            <Marker series={i} x={6} at={6} />
                        </svg>
                        <span class="rd-history__who">{e.login}</span>
                    </li>
                ))}
            </ul>
            <div
                class="rd-history__plot rd-focusable"
                role="group"
                tabIndex={0}
                aria-label="Chart of % remaining. Left and Right move between days."
                aria-describedby="rd-history-reading"
                onKeyDown={onKeyDown}
            >
                <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true">
                    {[0, 50, 100].map((value) => (
                        <g key={value}>
                            <line class="rd-history__grid" x1={LEFT} x2={RIGHT} y1={y(value)} y2={y(value)} />
                            <text class="rd-history__scale" x={LEFT - 6} y={y(value) + 3} text-anchor="end">{value}%</text>
                        </g>
                    ))}
                    <line class="rd-history__cursor" x1={x(day)} x2={x(day)} y1={TOP} y2={BOTTOM} />
                    {chart.days.map((date, at) =>
                        at % every === 0 ? (
                            <text key={date} class="rd-history__tick" x={x(at)} y={BOTTOM + 16} text-anchor="middle">{Number(date.slice(8))}</text>
                        ) : null,
                    )}
                    {chart.etaLines.map((l: EtaLine, i) => (
                        <line
                            key={i}
                            class={`rd-history__eta${l.current ? "" : " rd-history__eta--earlier"} ${seriesClass(series(l.engineer))}`}
                            x1={x(l.from.at)}
                            y1={y(l.from.value)}
                            x2={x(l.to.at)}
                            y2={y(l.to.value)}
                        />
                    ))}
                    {chart.lines.map((line: ChartLine, i) => (
                        <g key={i} class={seriesClass(series(line.engineer))}>
                            <polyline class="rd-history__line" points={line.points.map((p) => `${x(p.at)},${y(p.value)}`).join(" ")} />
                            {line.points.map((p) => (
                                <Marker key={p.at} series={series(line.engineer)} x={x(p.at)} at={y(p.value)} />
                            ))}
                        </g>
                    ))}
                    {chart.days.map((date, at) => (
                        <rect key={date} class="rd-history__hit" x={x(at) - step / 2} y={0} width={step} height={HEIGHT} onPointerEnter={() => setChosen(at)} />
                    ))}
                </svg>
            </div>
            <div id="rd-history-reading" class="rd-history__reading rd-text-small" role="status">
                <span class="rd-history__who">{formatDate(chart.days[day]!, today, "short")}</span>
                {day > chart.last ? (
                    <p>Still to come</p>
                ) : values.length === 0 ? (
                    <p>No unfinished step</p>
                ) : (
                    <ul class="rd-history__list">
                        {values.map((v) => (
                            <li key={`${v.engineer} ${v.text} ${v.point.ended}`}>
                                <span class="rd-history__who">{v.login}</span>: <span class="rd-history__step">{v.text}</span>, {v.point.value}% remaining, ETA {formatDate(v.point.eta, today)}
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </section>
    );
}
