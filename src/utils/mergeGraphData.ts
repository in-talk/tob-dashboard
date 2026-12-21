import { dispositionGraphData } from "@/types/dispositionGraphData";

// The per-client disposition graph exposes only percentages per time slot
// (e.g. xfer_pct) plus interval_total (the number of calls in that slot).
// To aggregate several clients into one chart we cannot just average the
// percentages — a client with 1000 calls must weigh more than one with 5.
// So we reconstruct each disposition's call count as pct * interval_total,
// sum the counts and totals across clients per time slot, then recompute the
// combined percentage. This is exact under the documented semantics
// (pct = disposition_count / interval_total * 100).

const PCT_FIELDS: (keyof dispositionGraphData)[] = [
  "xfer_pct",
  "dnc_pct",
  "dc_pct",
  "dair_pct",
  "ri_pct",
  "callbk_pct",
  "a_pct",
  "lb_pct",
  "np_pct",
  "fas_pct",
  "dnq_pct",
  "hp_pct",
  "na_pct",
];

function num(v: unknown): number {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? "0"));
  return Number.isFinite(n) ? n : 0;
}

/**
 * Merge the disposition graph rows of several clients into a single series,
 * grouped by time_slot, weighting percentages by each slot's interval_total.
 * Passing a single client's rows returns them unchanged.
 */
export function mergeGraphData(
  perClient: (dispositionGraphData[] | null | undefined)[]
): dispositionGraphData[] {
  const lists = perClient.filter(
    (l): l is dispositionGraphData[] => Array.isArray(l) && l.length > 0
  );
  if (lists.length === 0) return [];
  if (lists.length === 1) return lists[0];

  // slot key -> accumulator
  const acc = new Map<
    string,
    {
      base: dispositionGraphData;
      totalWeight: number;
      cumulative: number;
      counts: Record<string, number>;
    }
  >();

  for (const list of lists) {
    for (const row of list) {
      // time_slot is the large bucket and repeats for every small bucket, so
      // the small bucket (interval_breakdown) must be part of the key or
      // distinct points within an hour would be merged into one.
      const key = `${row.time_slot}|${row.interval_breakdown}`;
      let entry = acc.get(key);
      if (!entry) {
        entry = {
          base: row,
          totalWeight: 0,
          cumulative: 0,
          counts: Object.fromEntries(PCT_FIELDS.map((f) => [f, 0])),
        };
        acc.set(key, entry);
      }
      const weight = num(row.interval_total);
      entry.totalWeight += weight;
      entry.cumulative += num(row.cumulative_total);
      for (const f of PCT_FIELDS) {
        // reconstruct the disposition call count for this client+slot
        entry.counts[f] += (num(row[f]) * weight) / 100;
      }
    }
  }

  const merged: dispositionGraphData[] = [];
  for (const entry of acc.values()) {
    const row: dispositionGraphData = {
      ...entry.base,
      interval_total: entry.totalWeight,
      cumulative_total: entry.cumulative,
    };
    for (const f of PCT_FIELDS) {
      const pct =
        entry.totalWeight > 0 ? (entry.counts[f] / entry.totalWeight) * 100 : 0;
      // keep the same string shape the API/type use, rounded to 2 decimals
      (row[f] as unknown as string) = pct.toFixed(2);
    }
    merged.push(row);
  }

  // Preserve chronological ordering by time_slot, then by the small bucket.
  merged.sort((a, b) => {
    const t = String(a.time_slot).localeCompare(String(b.time_slot));
    return t !== 0 ? t : String(a.interval_breakdown).localeCompare(String(b.interval_breakdown));
  });
  return merged;
}
