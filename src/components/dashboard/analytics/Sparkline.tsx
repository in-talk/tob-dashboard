import { useId } from "react";

// Tiny dependency-free SVG sparkline. Draws a smooth-ish line + soft gradient
// fill for a small array of numbers. Used in the KPI hero cards to show the
// in-period trend without the weight of a full chart component.
export default function Sparkline({
  values,
  color = "#3b82f6",
  width = 120,
  height = 36,
  strokeWidth = 1.75,
}: {
  values: number[];
  color?: string;
  width?: number;
  height?: number;
  strokeWidth?: number;
}) {
  const gradId = useId();

  if (!values || values.length < 2) {
    // Not enough points to draw a line — render a flat baseline.
    return (
      <svg width={width} height={height} className="overflow-visible">
        <line
          x1={0}
          y1={height - 2}
          x2={width}
          y2={height - 2}
          stroke={color}
          strokeOpacity={0.25}
          strokeWidth={strokeWidth}
        />
      </svg>
    );
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pad = 2;
  const innerH = height - pad * 2;

  const points = values.map((v, i) => {
    const x = (i / (values.length - 1)) * width;
    const y = pad + innerH - ((v - min) / span) * innerH;
    return [x, y] as const;
  });

  const linePath = points
    .map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`)
    .join(" ");

  const areaPath =
    `${linePath} L${width},${height} L0,${height} Z`;

  const last = points[points.length - 1];

  return (
    <svg width={width} height={height} className="overflow-visible">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.28} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradId})`} stroke="none" />
      <path
        d={linePath}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={last[0]} cy={last[1]} r={2.5} fill={color} />
    </svg>
  );
}
