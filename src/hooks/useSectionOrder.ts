import { useCallback, useEffect, useMemo, useState } from "react";

/**
 * Persists the dashboard's section ordering so a user can arrange the layout
 * (drag, move up/down, or push a section to the top) and have it survive
 * reloads. The saved order is reconciled against the sections actually
 * available this render: ids no longer present are dropped, and newly added
 * ids (e.g. admin-only reports that appear after the session resolves) are
 * appended in their default position at the end.
 */
const STORAGE_KEY = "tob-dashboard-section-order-v1";

export function useSectionOrder(availableIds: string[]) {
  // `order` holds the user's saved preference; it may contain ids that are not
  // currently available and may be missing ids that are. Reconciliation below
  // produces the actual render order.
  const [order, setOrder] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);

  // Load the saved order once on mount (client-side only).
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        if (Array.isArray(saved)) {
          setOrder(saved.filter((x): x is string => typeof x === "string"));
        }
      }
    } catch {
      /* ignore malformed/unavailable storage */
    }
    setLoaded(true);
  }, []);

  // The effective, render-ready order: saved ids that are still available,
  // in saved order, followed by any available ids the save didn't cover.
  const orderedIds = useMemo(() => {
    const present = new Set(availableIds);
    const kept = order.filter((id) => present.has(id));
    const keptSet = new Set(kept);
    const appended = availableIds.filter((id) => !keptSet.has(id));
    return [...kept, ...appended];
  }, [order, availableIds]);

  const persist = useCallback((next: string[]) => {
    setOrder(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore storage write failures */
    }
  }, []);

  // Accepts the full reordered id list (used by drag-and-drop).
  const setOrderedIds = useCallback(
    (next: string[]) => persist(next),
    [persist]
  );

  const moveToTop = useCallback(
    (id: string) => {
      if (orderedIds[0] === id) return;
      persist([id, ...orderedIds.filter((x) => x !== id)]);
    },
    [orderedIds, persist]
  );

  const move = useCallback(
    (id: string, direction: -1 | 1) => {
      const idx = orderedIds.indexOf(id);
      const target = idx + direction;
      if (idx < 0 || target < 0 || target >= orderedIds.length) return;
      const next = [...orderedIds];
      [next[idx], next[target]] = [next[target], next[idx]];
      persist(next);
    },
    [orderedIds, persist]
  );

  const reset = useCallback(() => {
    setOrder([]);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }, []);

  // True when the current order differs from the natural/default order, so the
  // UI can offer a "Reset layout" affordance only when it is meaningful.
  const isCustom = useMemo(
    () => orderedIds.some((id, i) => availableIds[i] !== id),
    [orderedIds, availableIds]
  );

  return { orderedIds, setOrderedIds, moveToTop, move, reset, isCustom, loaded };
}
