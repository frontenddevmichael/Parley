import type { ReactNode } from "react";
import { ResponsiveLine } from "@nivo/line";
import { ResponsiveBar } from "@nivo/bar";
import { ResponsivePie } from "@nivo/pie";

export function HatchPattern({ id }: { id: string }) {
  return (
    <pattern id={id} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="5" height="5" fill="var(--bg-surface-2)" />
      <line x1="0" y1="0" x2="0" y2="5" stroke="var(--ink)" strokeWidth="1.5" opacity="0.5" />
    </pattern>
  );
}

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

/** Tiny axis-less area for KPI cards. */
export function Spark({ data, dataKey, color = "var(--ink)", height = 40 }: { data: object[]; dataKey: string; color?: string; height?: number }) {
  const series = [{ id: dataKey, data: (data as Record<string, number>[]).map((d, i) => ({ x: i, y: Number(d[dataKey]) })) }];
  return (
    <div style={{ height }} className="w-full" aria-hidden="true">
      <ResponsiveLine
        data={series}
        role="img"
        ariaLabel={`${dataKey} trend`}
        xScale={{ type: "linear" }}
        yScale={{ type: "linear", min: "auto", max: "auto" }}
        margin={{ top: 4, right: 0, bottom: 0, left: 0 }}
        enableGridX={false}
        enableGridY={false}
        axisTop={null}
        axisRight={null}
        axisBottom={null}
        axisLeft={null}
        colors={[color]}
        lineWidth={1.25}
        enablePoints={false}
        enableArea
        areaOpacity={0.22}
        areaBaselineValue={0}
        useMesh={false}
        animate
        motionConfig="gentle"
      />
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
