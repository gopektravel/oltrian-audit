"use client";

import { useMemo } from "react";
import type { EChartsOption } from "echarts";
import { EChart } from "./e-chart";

const SPECIALIST_COLORS: Record<string, string> = {
  ollie: "#4ead79",
  web: "#4a7fa5",
  spark: "#c98a2b",
  scout: "#8a6d3b",
  echo: "#7d5aa5",
  synthesis: "#153d2e",
};

/** Profit per month by specialist, from the base scenario. */
export function OpportunityChart({ items }: { items: { specialist: string; profit: number }[] }) {
  const option = useMemo<EChartsOption>(() => {
    const data = items.filter((i) => i.profit > 0).sort((a, b) => b.profit - a.profit);
    return {
      aria: { enabled: true },
      grid: { left: 8, right: 16, top: 24, bottom: 8, containLabel: true },
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" }, valueFormatter: (v) => Math.round(Number(v)).toLocaleString() },
      xAxis: { type: "category", data: data.map((d) => d.specialist), axisLine: { lineStyle: { color: "#e3e1d5" } }, axisLabel: { color: "#5f6a61", fontFamily: "IBM Plex Mono", fontSize: 10 } },
      yAxis: { type: "value", splitLine: { lineStyle: { color: "#efeee5" } }, axisLabel: { color: "#5f6a61", fontSize: 10 } },
      series: [
        {
          type: "bar",
          data: data.map((d) => ({ value: Math.round(d.profit), itemStyle: { color: SPECIALIST_COLORS[d.specialist] ?? "#153d2e", borderRadius: [4, 4, 0, 0] } })),
          barMaxWidth: 42,
          label: { show: true, position: "top", color: "#153d2e", fontSize: 10, formatter: (p) => Math.round(Number((p as { value?: unknown }).value ?? 0)).toLocaleString() },
        },
      ],
    };
  }, [items]);
  return <EChart option={option} height={240} label="Profit per month by specialist" />;
}
