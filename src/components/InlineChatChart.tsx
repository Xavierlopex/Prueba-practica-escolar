import React from 'react';
import { formatCurrencyCompact, formatInteger } from '../utils/format';

export interface InlineChartSeriesItem {
  label: string;
  value: number;
  secondaryValue?: number;
  formattedValue?: string;
}

export interface InlineChartPayload {
  id: string;
  title: string;
  subtitle: string;
  type: 'bar' | 'line';
  valueFormat: 'currency' | 'integer' | 'percent';
  primaryLabel: string;
  secondaryLabel?: string;
  items: InlineChartSeriesItem[];
}

export const InlineChatChart: React.FC<{ chart: InlineChartPayload }> = ({ chart }) => {
  if (!chart.items || chart.items.length === 0) return null;

  if (chart.type === 'line' && chart.items.length > 1) {
    const w = 340;
    const h = 118;
    const pad = { top: 12, right: 12, bottom: 24, left: 52 };
    const innerW = w - pad.left - pad.right;
    const innerH = h - pad.top - pad.bottom;

    const vals = chart.items.map((i) => i.value);
    const maxV = Math.max(...vals, 1) * 1.1;
    const minV = Math.min(...vals, 0);
    const span = Math.max(1, maxV - minV);

    const xAt = (idx: number) =>
      pad.left + (idx / Math.max(1, chart.items.length - 1)) * innerW;
    const yAt = (v: number) => pad.top + innerH - ((v - minV) / span) * innerH;

    const lineD = chart.items
      .map((item, idx) => `${idx === 0 ? 'M' : 'L'} ${xAt(idx).toFixed(1)} ${yAt(item.value).toFixed(1)}`)
      .join(' ');

    const firstLabel = chart.items[0]?.label ?? '';
    const lastLabel = chart.items[chart.items.length - 1]?.label ?? '';

    return (
      <div className="mt-2 bg-white border border-[#E2DFD5] rounded-md p-3 space-y-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <div className="text-[11px] font-semibold text-[#1A211D]">{chart.title}</div>
          <div className="text-[10px] text-[#6B736E]">{chart.subtitle}</div>
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto block">
          <line
            x1={pad.left}
            x2={pad.left + innerW}
            y1={yAt(minV)}
            y2={yAt(minV)}
            stroke="#ECE9E1"
            strokeWidth="1"
          />
          <line
            x1={pad.left}
            x2={pad.left + innerW}
            y1={yAt(maxV)}
            y2={yAt(maxV)}
            stroke="#ECE9E1"
            strokeWidth="1"
          />
          <text
            x={pad.left - 6}
            y={yAt(maxV) + 4}
            textAnchor="end"
            className="fill-[#6B736E] text-[9px] font-mono-tabular"
          >
            {formatCurrencyCompact(maxV)}
          </text>
          <text
            x={pad.left - 6}
            y={yAt(minV) + 3}
            textAnchor="end"
            className="fill-[#6B736E] text-[9px] font-mono-tabular"
          >
            {formatCurrencyCompact(minV)}
          </text>

          <path
            d={lineD}
            fill="none"
            stroke="#2C4A3E"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          {chart.items.map((item, idx) => (
            <circle
              key={idx}
              cx={xAt(idx)}
              cy={yAt(item.value)}
              r={2.5}
              fill="#B54D32"
            >
              <title>
                {item.label}: {item.formattedValue ?? formatInteger(item.value)}
              </title>
            </circle>
          ))}

          <text x={pad.left} y={h - 6} textAnchor="start" className="fill-[#6B736E] text-[9px]">
            {firstLabel}
          </text>
          <text x={pad.left + innerW} y={h - 6} textAnchor="end" className="fill-[#6B736E] text-[9px]">
            {lastLabel}
          </text>
        </svg>
      </div>
    );
  }

  const maxBar = Math.max(...chart.items.map((i) => Math.max(0, i.value)), 1);

  return (
    <div className="mt-2 bg-white border border-[#E2DFD5] rounded-md p-3 space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <div className="text-[11px] font-semibold text-[#1A211D]">{chart.title}</div>
        <div className="text-[10px] text-[#6B736E]">{chart.subtitle}</div>
      </div>
      <div className="space-y-1.5">
        {chart.items.map((item, idx) => {
          const pct = Math.max(0, Math.min(100, (item.value / maxBar) * 100));
          const isShop = item.label.toUpperCase() === 'SHOP';
          return (
            <div key={idx} className="space-y-0.5">
              <div className="flex items-baseline justify-between gap-2 text-[11px]">
                <span className="text-[#1A211D] font-medium truncate" title={item.label}>
                  {item.label}
                </span>
                <span className="font-mono-tabular font-semibold text-[#1A211D] shrink-0">
                  {item.formattedValue ?? formatCurrencyCompact(item.value)}
                </span>
              </div>
              <div className="h-1.5 w-full bg-[#EFEDE6] rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${isShop ? 'bg-[#B54D32]' : 'bg-[#2C4A3E]'}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
