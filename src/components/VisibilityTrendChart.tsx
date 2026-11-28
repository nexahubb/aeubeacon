import { TREND_LABELS } from '../types/admin';

interface VisibilityTrendChartProps {
  series: number[];
  labels?: string[];
  compact?: boolean;
}

export function VisibilityTrendChart({
  series,
  labels = TREND_LABELS,
  compact = false,
}: VisibilityTrendChartProps) {
  const safeSeries = series.length > 0 ? series : [0];
  const minVal = Math.min(...safeSeries);
  const maxVal = Math.max(...safeSeries);
  const plotMin = Math.max(0, Math.floor((minVal - 6) / 5) * 5);
  const plotMax = Math.ceil((maxVal + 5) / 5) * 5;
  const plotRange = Math.max(10, plotMax - plotMin);

  const heights = safeSeries.map(
    (val) => ((val - plotMin) / plotRange) * 66 + 14,
  );

  const columnCount = safeSeries.length;
  const svgWidth = Math.max(100, columnCount * 100);

  const polylinePoints = heights
    .map((h, idx) => {
      const x = idx * 100 + 50;
      const y = 100 - h;
      return `${x},${y.toFixed(2)}`;
    })
    .join(' ');

  const areaPoints =
    columnCount === 1
      ? `25,100 50,${(100 - heights[0]).toFixed(2)} 75,100`
      : `50,100 ${polylinePoints} ${(columnCount - 1) * 100 + 50},100`;
  const firstY = (100 - heights[0]).toFixed(2);
  const lastY = (100 - heights[heights.length - 1]).toFixed(2);

  return (
    <div className="w-full select-none">
      <div className={`relative w-full ${compact ? 'h-36 sm:h-40' : 'h-40 sm:h-44'}`}>
        {/* Subtle horizontal reference lines */}
        <div
          aria-hidden="true"
          className="absolute inset-0 flex flex-col justify-between pointer-events-none py-3"
        >
          <div className="border-t border-dashed border-slate-800/70 w-full" />
          <div className="border-t border-dashed border-slate-800/70 w-full" />
          <div className="border-t border-dashed border-slate-800/70 w-full" />
        </div>

        {/* Fluctuating line, soft area gradient, and overall rising baseline */}
        <svg
          viewBox={`0 0 ${svgWidth} 100`}
          preserveAspectRatio="none"
          aria-hidden="true"
          className="absolute inset-0 w-full h-full pointer-events-none"
        >
          <defs>
            <linearGradient id="aeoFluctuatingArea" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#14B8A6" stopOpacity="0.24" />
              <stop offset="75%" stopColor="#2563EB" stopOpacity="0.06" />
              <stop offset="100%" stopColor="#2563EB" stopOpacity="0" />
            </linearGradient>
          </defs>

          <polygon points={areaPoints} fill="url(#aeoFluctuatingArea)" />

          {columnCount > 1 && (
            <>
              <line
                x1="50"
                y1={firstY}
                x2={(columnCount - 1) * 100 + 50}
                y2={lastY}
                stroke="#14B8A6"
                strokeWidth="1.5"
                strokeDasharray="4 4"
                strokeOpacity="0.45"
                vectorEffect="non-scaling-stroke"
              />
              <polyline
                fill="none"
                stroke="#38BDF8"
                strokeWidth="2.5"
                strokeLinejoin="round"
                strokeLinecap="round"
                points={polylinePoints}
                vectorEffect="non-scaling-stroke"
              />
            </>
          )}
        </svg>

        {/* Aligned vertical bars + circular nodes + percentage labels */}
        <div
          className="relative z-10 grid h-full"
          style={{ gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))` }}
        >
          {safeSeries.map((val, idx) => {
            const h = heights[idx];
            const prev = idx > 0 ? safeSeries[idx - 1] : val;
            const isDip = idx > 0 && val < prev;

            return (
              <div
                key={`${labels[idx] ?? 'pt'}-${idx}`}
                className="relative h-full px-1 sm:px-2.5 flex justify-center"
              >
                <span
                  style={{ bottom: `calc(${h.toFixed(1)}% + 8px)` }}
                  className={`absolute font-mono text-[10px] sm:text-xs font-medium tabular-nums leading-none ${
                    isDip ? 'text-amber-300' : 'text-slate-200'
                  }`}
                >
                  {val}%
                </span>

                <div
                  style={{ height: `${h.toFixed(1)}%` }}
                  className={`self-end w-full max-w-[38px] rounded-t-md border-t transition-colors ${
                    isDip
                      ? 'bg-blue-600/25 border-amber-400/40'
                      : 'bg-gradient-to-t from-blue-600/30 to-teal-500/35 border-sky-400/50'
                  }`}
                />

                <span
                  aria-hidden="true"
                  style={{ bottom: `calc(${h.toFixed(1)}% - 4px)` }}
                  className={`absolute w-2 h-2 rounded-full ring-2 ring-[#060B19] ${
                    isDip ? 'bg-amber-300' : 'bg-teal-300'
                  }`}
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Period axis labels & subtle period-over-period delta */}
      <div
        className="grid pt-2 border-t border-slate-800/80 text-center"
        style={{ gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))` }}
      >
        {safeSeries.map((val, idx) => {
          const prev = idx > 0 ? safeSeries[idx - 1] : val;
          const delta = val - prev;
          return (
            <div key={`${labels[idx] ?? 'lbl'}-${idx}`} className="space-y-0.5">
              <div className="font-mono text-[10px] sm:text-[11px] text-slate-400 truncate px-1">
                {labels[idx] ?? `Run ${idx + 1}`}
              </div>
              {idx > 0 ? (
                <div
                  className={`hidden sm:block font-mono text-[10px] tabular-nums ${
                    delta < 0 ? 'text-amber-300/90' : 'text-teal-400/90'
                  }`}
                >
                  {delta > 0 ? `+${delta}` : delta}
                </div>
              ) : (
                <div className="hidden sm:block font-mono text-[10px] text-slate-500">base</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
