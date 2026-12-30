import React, { useId } from 'react';

/**
 * Donut chart summarizing shelf medicine health (Healthy, Low Stock, Out of Stock).
 */
export const StockHealthDonutChart: React.FC<{
  healthyCount: number;
  lowCount: number;
  outCount: number;
}> = ({ healthyCount, lowCount, outCount }) => {
  const total = Math.max(healthyCount + lowCount + outCount, 1);
  const r = 42;
  const c = 2 * Math.PI * r;

  const segments = [
    { label: 'Healthy Stock', value: healthyCount, color: 'var(--fm-chart-healthy)' },
    { label: 'Low Stock', value: lowCount, color: 'var(--fm-chart-warn)' },
    { label: 'Out of Stock', value: outCount, color: 'var(--fm-chart-danger)' },
  ];

  let offset = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-5">
      <svg viewBox="0 0 120 120" className="w-28 h-28 shrink-0" role="img" aria-label="Stock health composition">
        <circle cx="60" cy="60" r={r} fill="none" stroke="var(--fm-chart-track)" strokeWidth="14" />
        <g transform="rotate(-90 60 60)">
          {segments.map((seg) => {
            if (seg.value <= 0) return null;
            const dash = (seg.value / total) * c;
            const gap = c - dash;
            const el = (
              <circle
                key={seg.label}
                cx="60"
                cy="60"
                r={r}
                fill="none"
                stroke={seg.color}
                strokeWidth="14"
                strokeDasharray={`${dash} ${gap}`}
                strokeDashoffset={-offset}
                strokeLinecap="butt"
              />
            );
            offset += dash;
            return el;
          })}
        </g>
      {/* SVG chart backgrounds & labels using CSS theme tokens */}
      <text
        x="60"
        y="57"
        textAnchor="middle"
        fontSize="18"
        fontWeight="700"
        fontFamily="Plus Jakarta Sans, sans-serif"
        fill="var(--fm-heading)"
      >
          {healthyCount + lowCount + outCount}
        </text>
        <text
          x="60"
          y="72"
          textAnchor="middle"
          fontSize="9"
          fontWeight="500"
          fill="var(--fm-muted)"
        >
          SKUs
        </text>
      </svg>

      <div className="flex-1 w-full space-y-2 text-xs">
        {segments.map((seg) => {
          const pct = Math.round((seg.value / total) * 100);
          return (
            <div key={seg.label} className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[var(--fm-text)] font-medium">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: seg.color }} />
                  {seg.label}
                </span>
                <span className="font-mono text-[var(--fm-muted)] tabular-nums">
                  {seg.value} ({pct}%)
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/**
 * Quantitative shaded bar chart for stock movement (Added, Sold, Adjustments).
 */
export const StockMovementBarChart: React.FC<{
  added: number;
  sold: number;
  adjustments: number;
}> = ({ added, sold, adjustments }) => {
  const uid = useId().replace(/:/g, '');
  const maxVal = Math.max(added, sold, adjustments, 10);
  const yTicks = [0, Math.round(maxVal / 2), maxVal];

  const bars = [
    { label: 'Added', value: added, gradId: `barForest-${uid}`, stroke: 'var(--fm-chart-healthy)', x: 56 },
    { label: 'Sold', value: sold, gradId: `barTerra-${uid}`, stroke: 'var(--fm-chart-secondary)', x: 162 },
    { label: 'Adjust / Return', value: adjustments, gradId: `barBrass-${uid}`, stroke: 'var(--fm-chart-warn)', x: 268 },
  ];

  return (
    <svg
      viewBox="0 0 380 175"
      className="w-full h-44 bg-[var(--fm-surface-2)] border border-[var(--fm-border)] rounded-xl"
      role="img"
      aria-label="Stock movement comparison chart"
    >
      <defs>
        <linearGradient id={`barForest-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--fm-chart-healthy-soft)" />
          <stop offset="100%" stopColor="var(--fm-chart-healthy)" />
        </linearGradient>
        <linearGradient id={`barTerra-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--fm-chart-secondary-soft)" />
          <stop offset="100%" stopColor="var(--fm-chart-secondary)" />
        </linearGradient>
        <linearGradient id={`barBrass-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--fm-chart-warn-soft)" />
          <stop offset="100%" stopColor="var(--fm-chart-warn)" />
        </linearGradient>
      </defs>

      {/* Horizontal reference gridlines */}
      {yTicks.map((tick) => {
        const yPos = 132 - Math.round((tick / maxVal) * 92);
        return (
          <g key={tick}>
            <line
              x1="38"
              y1={yPos}
              x2="358"
              y2={yPos}
              stroke="var(--fm-chart-grid)"
              strokeDasharray={tick === 0 ? undefined : '3 3'}
              strokeWidth="1"
            />
            <text
              x="30"
              y={yPos + 3}
              textAnchor="end"
              fontSize="9"
              fontFamily="JetBrains Mono, monospace"
              fill="var(--fm-chart-axis)"
            >
              {tick}
            </text>
          </g>
        );
      })}

      {/* Bars */}
      {bars.map((bar) => {
        const h = Math.max(6, Math.round((bar.value / maxVal) * 92));
        const y = 132 - h;
        return (
          <g key={bar.label}>
            <rect
              x={bar.x}
              y={y}
              width="66"
              height={h}
              rx="6"
              fill={`url(#${bar.gradId})`}
            />
            <rect
              x={bar.x + 2}
              y={y + 2}
              width="62"
              height="3"
              rx="1.5"
              fill="#FFFCF6"
              fillOpacity="0.25"
            />
            <text
              x={bar.x + 33}
              y={y - 7}
              textAnchor="middle"
              fontSize="11.5"
              fontFamily="JetBrains Mono, monospace"
              fill="var(--fm-text)"
              fontWeight="700"
            >
              {bar.value}
            </text>
            <text
              x={bar.x + 33}
              y="154"
              textAnchor="middle"
              fontSize="10.5"
              fontWeight="600"
              fill="var(--fm-muted)"
            >
              {bar.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
};

/**
 * Smooth spline area trend chart comparing Value Saved vs Value at Risk across rescue milestones.
 */
export const ExpiryRescueTrendChart: React.FC<{
  savedValues: number[];
  riskTotal: number;
  savedTotal: number;
}> = ({ savedValues, riskTotal, savedTotal }) => {
  const uid = useId().replace(/:/g, '');

  // Build a smooth cumulative curve from actual resolved cases (or clean baseline if empty)
  const rawSeries =
    savedValues.length >= 2
      ? savedValues.reduce<number[]>((acc, val) => {
          acc.push((acc[acc.length - 1] || 0) + val);
          return acc;
        }, [])
      : savedValues.length === 1
      ? [0, Math.round(savedValues[0] * 0.45), savedValues[0]]
      : [0, 0, 0];

  const points = [0, ...rawSeries];
  const maxY = Math.max(savedTotal, riskTotal * 0.6, 500);
  const w = 360;
  const h = 112;
  const padX = 20;
  const padY = 18;
  const usableW = w - padX * 2;
  const usableH = h - padY * 2;

  const coords = points.map((val, idx) => ({
    x: padX + (idx / Math.max(points.length - 1, 1)) * usableW,
    y: padY + usableH - Math.min(1, val / maxY) * usableH,
    val,
  }));

  const linePath = coords.reduce((acc, pt, idx) => {
    if (idx === 0) return `M ${pt.x} ${pt.y}`;
    const prev = coords[idx - 1];
    const cx = (prev.x + pt.x) / 2;
    return `${acc} C ${cx} ${prev.y}, ${cx} ${pt.y}, ${pt.x} ${pt.y}`;
  }, '');

  const areaPath = `${linePath} L ${coords[coords.length - 1].x} ${h - 10} L ${coords[0].x} ${h - 10} Z`;

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="w-full h-28 bg-[var(--fm-surface)] border border-[var(--fm-success-border)] rounded-xl"
      role="img"
      aria-label="Cumulative expiry rescue savings trend"
    >
      <defs>
        <linearGradient id={`rescueArea-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--fm-chart-area)" stopOpacity="0.34" />
          <stop offset="100%" stopColor="var(--fm-chart-area)" stopOpacity="0.02" />
        </linearGradient>
      </defs>

      <line x1={padX} y1={h - 10} x2={w - padX} y2={h - 10} stroke="var(--fm-chart-grid)" strokeWidth="1" />
      <line x1={padX} y1={h / 2} x2={w - padX} y2={h / 2} stroke="var(--fm-chart-grid)" strokeDasharray="3 3" strokeWidth="1" />

      <path d={areaPath} fill={`url(#rescueArea-${uid})`} />
      <path d={linePath} fill="none" stroke="var(--fm-chart-line)" strokeWidth="2.4" strokeLinecap="round" />

      {coords.map((pt, i) => (
        <circle
          key={i}
          cx={pt.x}
          cy={pt.y}
          r={i === coords.length - 1 ? 4.2 : 3}
          fill={i === coords.length - 1 ? 'var(--fm-chart-warn)' : 'var(--fm-surface)'}
          stroke="var(--fm-chart-line)"
          strokeWidth="1.8"
        />
      ))}
    </svg>
  );
};

/**
 * Radial segmented 5-pharmacy Collective Pool progress ring gauge.
 */
export const PoolProgressRing: React.FC<{
  participating: number;
  threshold: number;
  unlocked: boolean;
}> = ({ participating, threshold, unlocked }) => {
  const slots = Math.max(threshold, 5);
  const r = 24;
  const c = 2 * Math.PI * r;
  const gapPx = 4;
  const segLen = Math.max(2, c / slots - gapPx);

  return (
    <svg
      viewBox="0 0 64 64"
      className="w-16 h-16 shrink-0"
      role="img"
      aria-label={`${participating} of ${threshold} pharmacies joined`}
    >
      <g transform="rotate(-90 32 32)">
        {Array.from({ length: slots }).map((_, idx) => {
          const filled = idx < participating;
          const rot = (idx / slots) * 360;
          return (
            <circle
              key={idx}
              cx="32"
              cy="32"
              r={r}
              fill="none"
              stroke={
                filled
                  ? unlocked
                    ? 'var(--fm-chart-healthy)'
                    : idx === participating - 1
                    ? 'var(--fm-chart-secondary)'
                    : 'var(--fm-chart-healthy)'
                  : 'var(--fm-chart-track)'
              }
              strokeWidth="6.5"
              strokeDasharray={`${segLen} ${c}`}
              strokeLinecap="round"
              transform={`rotate(${rot} 32 32)`}
            />
          );
        })}
      </g>
      <text
        x="32"
        y="35"
        textAnchor="middle"
        fontSize="12"
        fontWeight="700"
        fontFamily="JetBrains Mono, monospace"
        fill={unlocked ? 'var(--fm-accent)' : 'var(--fm-warn-fg)'}
      >
        {participating}/{threshold}
      </text>
    </svg>
  );
};
