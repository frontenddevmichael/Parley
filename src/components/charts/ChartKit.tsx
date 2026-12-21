import { useId, type ReactNode } from "react";
import { ResponsiveLine } from "@nivo/line";
import { ResponsiveBar } from "@nivo/bar";
import { ResponsivePie } from "@nivo/pie";

type TipRow = { name?: string | number; value?: number | string; color?: string; stroke?: string; dataKey?: string | number };
type TipProps = { active?: boolean; payload?: readonly TipRow[]; label?: string | number; unit?: string };

/** Shadow-only tooltip (no border) shared by every chart. */
export function ChartTooltip({ active, payload, label, unit = "" }: TipProps) {
  if (!active || !payload?.length) return null;
  return (
    <div className="min-w-[132px] rounded-[var(--r-sm)] bg-[var(--bg-surface)] px-3 py-2 text-[12px] shadow-[var(--sh-2)]">
      {label !== undefined && label !== "" && <p className="mb-1 text-[var(--text-3)]">{label}</p>}
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {payload.map((row) => (
          <li key={String(row.dataKey ?? row.name)} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-[var(--text-2)]">
              <span className="h-2 w-2 rounded-full" style={{ background: row.stroke ?? row.color ?? "var(--ink)" }} />
              {row.name}
            </span>
            <span className="tabular text-[var(--text-1)]">
              {row.value}
              {unit}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}


export type TrendPoint = { label: string; conversations: number; resolved: number };

/** Area chart with gradient fill, dashed crosshair and a second (green) comparison line. */
export function TrendChart({ data, height = 224 }: { data: TrendPoint[]; height?: number }) {
  const series = [
    { id: "Conversations", color: "var(--ink)", data: data.map((d) => ({ x: d.label, y: d.conversations })) },
    { id: "Resolved by Parley", color: "var(--ok)", data: data.map((d) => ({ x: d.label, y: d.resolved })) },
  ];
  return (
    <div style={{ height }} className="w-full" role="img" aria-label="Conversations over time">
      <ResponsiveLine
        data={series}
        role="presentation"
        margin={{ top: 8, right: 8, bottom: 24, left: 32 }}
        xScale={{ type: "point" }}
        yScale={{ type: "linear", min: 0, max: "auto" }}
        curve="monotoneX"
        colors={(d) => (d as { color?: string }).color ?? "var(--ink)"}
        lineWidth={1.5}
        enablePoints={false}
        enableGridX={false}
        enableGridY
        gridYValues={4}
        axisBottom={{ tickSize: 0, tickPadding: 8, tickRotation: 0 }}
        axisLeft={{ tickSize: 0, tickPadding: 4, tickValues: 4 }}
        theme={{
          text: { fill: "var(--text-3)", fontSize: 11 },
          grid: { line: { stroke: "var(--hairline)", strokeDasharray: "3 6" } },
          tooltip: {
            container: {
              background: "var(--bg-surface)",
              color: "var(--text-1)",
              fontSize: 12,
              borderRadius: 8,
              boxShadow: "var(--sh-2)",
            },
          },
        }}
        useMesh
        animate
        motionConfig="gentle"
      />
    </div>
  );
}

export type BarPoint = { label: string; conversations: number; resolved: number };

type BarRow = { label: string; resolved: number; rest: number };

/**
 * Stacked bars for a period: the part Parley resolved is solid ink, the rest is
 * hatched, so one bar reads as "conversations, of which Parley handled N".
 * Omit `height` to fill the parent (the parent must then have a height of its own).
 */
export function TrendBars({ data, height }: { data: BarPoint[]; height?: number }) {
  // One pattern per instance, so two charts on a page never fight over the id.
  const hatchId = `hatch${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const rows: BarRow[] = data.map((d) => ({
    label: d.label,
    resolved: d.resolved,
    rest: Math.max(0, d.conversations - d.resolved),
  }));
  const step = Math.max(1, Math.ceil(rows.length / 7));
  const tickValues = rows.filter((_, index) => index % step === 0).map((row) => row.label);
  return (
    <div
      style={{ height: height ?? "100%" }}
      className="w-full"
      role="img"
      aria-label="Conversations over time, and how many Parley resolved"
    >
      <div aria-hidden="true" className="h-full w-full">
        <ResponsiveBar
          data={rows}
          keys={["resolved", "rest"]}
          indexBy="label"
          margin={{ top: 8, right: 8, bottom: 24, left: 32 }}
          padding={0.32}
          borderRadius={6}
          borderWidth={0}
          colors={(d) => (d.id === "resolved" ? "var(--ink)" : `url(#${hatchId})`)}
          defs={[
            {
              id: hatchId,
              type: "patternLines",
              background: "var(--bg-surface-2)",
              color: "color-mix(in srgb, var(--ink) 34%, transparent)",
              spacing: 5,
              rotation: 45,
              lineWidth: 1.5,
            },
          ]}
          enableLabel={false}
          enableGridX={false}
          enableGridY
          gridYValues={4}
          axisBottom={{ tickSize: 0, tickPadding: 8, tickValues }}
          axisLeft={{ tickSize: 0, tickPadding: 4, tickValues: 4 }}
          theme={{
            text: { fill: "var(--text-3)", fontSize: 11 },
            grid: { line: { stroke: "var(--hairline)", strokeDasharray: "3 6" } },
            tooltip: {
              container: {
                background: "var(--bg-surface)",
                color: "var(--text-1)",
                fontSize: 12,
                borderRadius: 8,
                boxShadow: "var(--sh-2)",
                padding: 0,
              },
            },
          }}
          tooltip={(d) => (
            <div className="min-w-[156px] px-3 py-2">
              <p className="mb-1 text-[12px] text-[var(--text-3)]">{d.indexValue}</p>
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                <li className="flex items-center justify-between gap-4">
                  <span className="flex items-center gap-1.5 text-[var(--text-2)]">
                    <span className="h-2 w-2 rounded-full bg-[var(--ink)]" aria-hidden="true" />
                    Resolved by Parley
                  </span>
                  <span className="tabular text-[var(--text-1)]">{d.data.resolved}</span>
                </li>
                <li className="flex items-center justify-between gap-4">
                  <span className="flex items-center gap-1.5 text-[var(--text-2)]">
                    <span className="hatch h-2 w-2 rounded-[3px]" aria-hidden="true" />
                    Conversations
                  </span>
                  <span className="tabular text-[var(--text-1)]">{d.data.resolved + d.data.rest}</span>
                </li>
              </ul>
            </div>
          )}
          animate
          motionConfig="gentle"
        />
      </div>
    </div>
  );
}


export type Segment = { name: string; value: number; fill: string };

/** Donut; a segment with fill "hatch" gets the diagonal hatch pattern. Children render in the centre. */
export function Donut({ segments, size = 168, children }: { segments: Segment[]; size?: number; children?: ReactNode }) {
  const live = segments.filter((s) => s.value > 0).length;
  const data = segments.map((s) => ({
    id: s.name,
    label: s.name,
    value: s.value,
    color: s.fill === "hatch" ? "var(--text-3)" : s.fill,
    hatch: s.fill === "hatch",
  }));
  return (
    <div className="relative mx-auto" style={{ width: size, height: size }} role="img" aria-label="Chart breakdown">
      <div aria-hidden="true" className="h-full w-full">
        <ResponsivePie
          data={data}
          innerRadius={0.74}
          padAngle={live > 1 ? 3 : 0}
          cornerRadius={8}
          colors={{ datum: "data.color" }}
          borderWidth={0}
          enableArcLinkLabels={false}
          enableArcLabels={false}
          animate
          motionConfig="gentle"
        />
      </div>
      <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}


export function hourLabel(hour: number): string {
  const suffix = hour < 12 ? "am" : "pm";
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${h}${suffix}`;
}

/** 24 rounded bars; the peak hour is solid ink, the rest hatched. */
export function HoursBars({ data, height = 132 }: { data: { hour: number; count: number }[]; height?: number }) {
  const rows = data.map((d) => ({ hour: d.hour, count: d.count, label: hourLabel(d.hour) }));
  const max = Math.max(0, ...rows.map((r) => r.count));
  const peakHour = rows.find((r) => r.count === max && max > 0)?.hour;
  return (
    <div style={{ height }} className="w-full" role="img" aria-label="Customer messages by hour of day">
      <div aria-hidden="true" className="h-full w-full">
      <ResponsiveBar
        data={rows}
        keys={["count"]}
        indexBy="label"
        margin={{ top: 4, right: 0, bottom: 0, left: 0 }}
        padding={0.35}
        colors={(d) => ((d.data as { hour: number }).hour === peakHour ? "var(--ink)" : "var(--text-3)")}
        borderRadius={6}
        enableLabel={false}
        enableGridY={false}
        axisBottom={null}
        axisLeft={null}
        theme={{
          tooltip: {
            container: {
              background: "var(--bg-surface)",
              color: "var(--text-1)",
              fontSize: 12,
              borderRadius: 8,
              boxShadow: "var(--sh-2)",
            },
          },
        }}
        tooltip={(d) => `${d.indexValue}: ${d.value} msgs`}
        animate
        motionConfig="gentle"
      />
      </div>
    </div>
  );
}
