import { ResponsiveLine } from "@nivo/line";
import type { TrendPoint } from "./ChartKit";

const ink = "var(--ink)";
const ok = "var(--ok)";
const text3 = "var(--text-3)";
const hairline = "var(--hairline)";
const surface = "var(--bg-surface)";

export function NivoTrendChart({ data, height = 216 }: { data: TrendPoint[]; height?: number }) {
  const series = [
    {
      id: "Conversations",
      color: ink,
      data: data.map((d) => ({ x: d.label, y: d.conversations })),
    },
    {
      id: "Resolved by Parley",
      color: ok,
      data: data.map((d) => ({ x: d.label, y: d.resolved })),
    },
  ];
  return (
    <div style={{ height }} className="w-full" role="img" aria-label="Conversations over time">
      <div aria-hidden="true" className="h-full w-full">
      <ResponsiveLine
        data={series}
        margin={{ top: 8, right: 8, bottom: 24, left: 32 }}
        xScale={{ type: "point" }}
        yScale={{ type: "linear", min: 0, max: "auto" }}
        curve="monotoneX"
        colors={(d) => d.color ?? ink}
        lineWidth={1.5}
        enablePoints={false}
        enableGridX={false}
        enableGridY
        gridYValues={4}
        axisBottom={{
          tickSize: 0,
          tickPadding: 8,
        }}
        axisLeft={{
          tickSize: 0,
          tickPadding: 4,
          tickValues: 4,
        }}
        theme={{
          text: { fill: text3, fontSize: 11 },
          grid: { line: { stroke: hairline, strokeDasharray: "3 6" } },
          tooltip: {
            container: {
              background: surface,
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
    </div>
  );
}
