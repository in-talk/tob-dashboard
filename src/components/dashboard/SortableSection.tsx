import type { ReactNode } from "react";
import { Reorder, useDragControls } from "framer-motion";
import {
  GripVertical,
  ChevronUp,
  ChevronDown,
  ArrowUpToLine,
} from "lucide-react";

interface SortableSectionProps {
  id: string;
  label: string;
  isFirst: boolean;
  isLast: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onMoveToTop: () => void;
  children: ReactNode;
}

/**
 * Wraps a dashboard section with layout controls: a drag handle (works with
 * both mouse and touch via framer-motion drag controls) plus explicit
 * move-to-top / up / down buttons so the layout can be rearranged reliably on
 * mobile where dragging is fiddly. The toolbar sits top-right, revealed on
 * hover on desktop and shown subtly at all times on touch screens.
 *
 * `dragListener={false}` disables whole-card dragging so interactions inside
 * charts and tables are never hijacked — only the grip handle starts a drag.
 */
export default function SortableSection({
  id,
  label,
  isFirst,
  isLast,
  onMoveUp,
  onMoveDown,
  onMoveToTop,
  children,
}: SortableSectionProps) {
  const controls = useDragControls();

  const btn =
    "p-1 rounded text-gray-500 dark:text-gray-400 enabled:hover:text-gray-900 dark:enabled:hover:text-white enabled:hover:bg-gray-100 dark:enabled:hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed transition-colors";

  return (
    <Reorder.Item
      as="div"
      value={id}
      dragListener={false}
      dragControls={controls}
      className="relative group/section rounded-lg"
      whileDrag={{
        scale: 1.01,
        boxShadow: "0 12px 32px rgba(0,0,0,0.25)",
        zIndex: 50,
      }}
    >
      <div
        className="absolute right-1.5 top-1.5 z-20 flex items-center gap-0.5 rounded-md border border-gray-200 dark:border-white/10 bg-white/80 dark:bg-gray-900/80 backdrop-blur px-0.5 py-0.5 shadow-sm opacity-70 sm:opacity-0 sm:group-hover/section:opacity-100 focus-within:opacity-100 transition-opacity"
        role="toolbar"
        aria-label={`${label} layout controls`}
      >
        <button
          type="button"
          onPointerDown={(e) => controls.start(e)}
          title="Drag to reorder"
          aria-label={`Drag ${label}`}
          className={`${btn} cursor-grab active:cursor-grabbing touch-none`}
        >
          <GripVertical className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onMoveToTop}
          disabled={isFirst}
          title="Move to top"
          aria-label={`Move ${label} to top`}
          className={btn}
        >
          <ArrowUpToLine className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onMoveUp}
          disabled={isFirst}
          title="Move up"
          aria-label={`Move ${label} up`}
          className={btn}
        >
          <ChevronUp className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onMoveDown}
          disabled={isLast}
          title="Move down"
          aria-label={`Move ${label} down`}
          className={btn}
        >
          <ChevronDown className="h-4 w-4" />
        </button>
      </div>

      {children}
    </Reorder.Item>
  );
}
