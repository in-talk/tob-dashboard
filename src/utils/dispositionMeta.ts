// Central disposition metadata — keys, human labels, and colors — so every
// analytics chart (donut, ranked bar, stacked volume, leaderboard) and the KPI
// hero share ONE source of truth for naming and color. Colors match the
// existing DispositionChart palette so the whole dashboard reads as one system.

import type { AgentReportRow } from "@/utils/transformAgentData";
import type { DispositionGraph } from "@/utils/transformGraphData";

// Count-based dispositions, matching the fields on AgentReportRow.
export type DispoKey =
  | "xfer"
  | "dnc"
  | "dc"
  | "dair"
  | "ri"
  | "callbk"
  | "a"
  | "lb"
  | "np"
  | "na"
  | "fas"
  | "dnq"
  | "rec"
  | "other";

export interface DispoMeta {
  key: DispoKey;
  label: string;
  color: string;
}

// Order here is the canonical display order (roughly most→least operationally
// interesting). Colors are the DispositionChart hues, extended for rec/other.
export const DISPOSITIONS: DispoMeta[] = [
  { key: "xfer", label: "XFER", color: "#3b82f6" }, // Blue
  { key: "dair", label: "DAIR", color: "#f59e0b" }, // Amber
  { key: "ri", label: "RI", color: "#8b5cf6" }, // Violet
  { key: "a", label: "A", color: "#06b6d4" }, // Cyan
  { key: "callbk", label: "CallBK", color: "#f97316" }, // Orange
  { key: "dnq", label: "DNQ", color: "#dc2626" }, // Red
  { key: "lb", label: "LB", color: "#14b8a6" }, // Teal
  { key: "na", label: "NA", color: "#64748b" }, // Slate
  { key: "dc", label: "DC", color: "#10b981" }, // Emerald
  { key: "rec", label: "REC", color: "#22c55e" }, // Green
  { key: "dnc", label: "DNC", color: "#ef4444" }, // Red
  { key: "np", label: "NP", color: "#d946ef" }, // Fuchsia
  { key: "fas", label: "FAS", color: "#ec4899" }, // Pink
  { key: "other", label: "Other", color: "#94a3b8" }, // Gray
];

export const DISPO_BY_KEY: Record<DispoKey, DispoMeta> = DISPOSITIONS.reduce(
  (acc, d) => {
    acc[d.key] = d;
    return acc;
  },
  {} as Record<DispoKey, DispoMeta>
);

// ---- Aggregation helpers -------------------------------------------------

export interface DispoTotal extends DispoMeta {
  count: number;
  pct: number; // share of all calls, 0–100
}

export interface AggregatedTotals {
  totalCalls: number;
  agentCount: number;
  perDisposition: DispoTotal[]; // sorted desc by count, zero-count removed
  topDisposition: DispoTotal | null;
  transferRate: number; // xfer / totalCalls * 100
}

function num(v: string | undefined): number {
  const n = parseInt(v ?? "0", 10);
  return Number.isFinite(n) ? n : 0;
}

// Sum an AgentReportRow[] into totals + per-disposition counts/shares.
export function aggregateAgentReport(rows: AgentReportRow[]): AggregatedTotals {
  const counts: Record<DispoKey, number> = {
    xfer: 0, dnc: 0, dc: 0, dair: 0, ri: 0, callbk: 0, a: 0,
    lb: 0, np: 0, na: 0, fas: 0, dnq: 0, rec: 0, other: 0,
  };
  let totalCalls = 0;

  for (const row of rows) {
    totalCalls += row.totalCalls || 0;
    for (const d of DISPOSITIONS) {
      counts[d.key] += num(row[d.key]?.count);
    }
  }

  const perDisposition: DispoTotal[] = DISPOSITIONS.map((d) => {
    const count = counts[d.key];
    return {
      ...d,
      count,
      pct: totalCalls > 0 ? (count / totalCalls) * 100 : 0,
    };
  })
    .filter((d) => d.count > 0)
    .sort((a, b) => b.count - a.count);

  return {
    totalCalls,
    agentCount: rows.length,
    perDisposition,
    topDisposition: perDisposition[0] ?? null,
    transferRate: totalCalls > 0 ? (counts.xfer / totalCalls) * 100 : 0,
  };
}

// ---- Time-series helpers (for sparklines + stacked volume) ---------------

// Map a count-based DispoKey to the matching percentage field on the graph
// series. The time series exposes `hp` where the agent report uses `rec`;
// `other` has no series, so it's omitted from time-based charts.
const SERIES_PCT_FIELD: Partial<Record<DispoKey, keyof DispositionGraph>> = {
  xfer: "xferPercentage",
  dnc: "dncPercentage",
  dc: "dcPercentage",
  dair: "dairPercentage",
  ri: "riPercentage",
  callbk: "callbkPercentage",
  a: "aPercentage",
  lb: "lbPercentage",
  np: "npPercentage",
  na: "naPercentage",
  fas: "fasPercentage",
  dnq: "dnqPercentage",
  rec: "hpPercentage",
};

export interface VolumePoint {
  label: string; // x-axis label (fullTimeLabel)
  total: number; // calls in this interval
  [dispoLabel: string]: number | string; // reconstructed per-disposition count
}

// Reconstruct per-interval disposition COUNTS from the percentage series and
// each interval's total, for the stacked volume chart. Counts are rounded, so
// the stack may be off by ±1 vs the exact total — fine for a volume picture.
export function buildVolumeSeries(series: DispositionGraph[]): {
  data: VolumePoint[];
  activeKeys: DispoKey[];
} {
  if (!series?.length) return { data: [], activeKeys: [] };

  const activeSet = new Set<DispoKey>();

  const data: VolumePoint[] = series.map((entry) => {
    const point: VolumePoint = {
      label: entry.fullTimeLabel,
      total: entry.intervalTotal || 0,
    };
    for (const d of DISPOSITIONS) {
      const field = SERIES_PCT_FIELD[d.key];
      if (!field) continue;
      const pct = Number(entry[field] ?? 0);
      const count = Math.round((pct / 100) * (entry.intervalTotal || 0));
      point[d.label] = count;
      if (count > 0) activeSet.add(d.key);
    }
    return point;
  });

  const activeKeys = DISPOSITIONS.filter((d) => activeSet.has(d.key)).map(
    (d) => d.key
  );
  return { data, activeKeys };
}

// A simple numeric spark series (e.g. call volume per interval) for sparklines.
export function totalsSparkline(series: DispositionGraph[]): number[] {
  return (series ?? []).map((e) => e.intervalTotal || 0);
}

// Per-disposition count sparkline across intervals.
export function dispoSparkline(
  series: DispositionGraph[],
  key: DispoKey
): number[] {
  const field = SERIES_PCT_FIELD[key];
  if (!field) return [];
  return (series ?? []).map((e) =>
    Math.round((Number(e[field] ?? 0) / 100) * (e.intervalTotal || 0))
  );
}
