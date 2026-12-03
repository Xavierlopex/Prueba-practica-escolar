import React, { useMemo, useRef, useState, useEffect } from 'react';
import { TimeSeriesPoint } from '../utils/analytics';
import { ForecastPoint, ForecastResult } from '../utils/forecasting';
import {
  formatCurrency,
  formatCurrencyCompact,
  formatInteger,
  formatPercent,
} from '../utils/format';

interface TimeSeriesChartProps {
  data: TimeSeriesPoint[];
  height?: number;
  showSecondaryUnits?: boolean;
  mode?: 'financial' | 'volume' | 'sources';
  forecast?: ForecastResult | null;
}

interface TimelineSlot {
  periodKey: string;
  periodLabel: string;
  kind: 'historical' | 'forecast';
  isIncompleteHistorical: boolean;
  historical: TimeSeriesPoint | null;
  forecast: ForecastPoint | null;
}

export const TimeSeriesChart: React.FC<TimeSeriesChartProps> = ({
  data,
  height = 300,
  mode = 'financial',
  forecast = null,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(760);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 100) setWidth(w);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const validData = useMemo(
    () => data.filter((d) => d.periodKey !== '9999-99-99'),
    [data]
  );

  const showForecast = Boolean(
    forecast &&
      forecast.enabled &&
      forecast.isViableForRequested &&
      forecast.points.length > 0 &&
      validData.length > 0
  );

  const slots: TimelineSlot[] = useMemo(() => {
    const base: TimelineSlot[] = validData.map((d) => {
      const isIncomplete = Boolean(
        forecast?.incompletePeriod.isIncomplete &&
          forecast.incompletePeriod.periodKey === d.periodKey
      );
      return {
        periodKey: d.periodKey,
        periodLabel: d.periodLabel,
        kind: 'historical',
        isIncompleteHistorical: isIncomplete,
        historical: d,
        forecast:
          isIncomplete && showForecast && forecast?.partialPeriodReference
            ? forecast.partialPeriodReference
            : null,
      };
    });

    if (showForecast && forecast) {
      for (const fp of forecast.points) {
        base.push({
          periodKey: fp.periodKey,
          periodLabel: fp.periodLabel,
          kind: 'forecast',
          isIncompleteHistorical: false,
          historical: null,
          forecast: fp,
        });
      }
    }
    return base;
  }, [validData, forecast, showForecast]);

  if (validData.length === 0) {
    return (
      <div className="h-[240px] flex items-center justify-center text-sm text-[#545D57] border border-dashed border-[#E2DFD5] rounded-lg bg-[#FAF9F5]">
        No hay periodos con fecha válida para los filtros seleccionados.
      </div>
    );
  }

  const pad = { top: 20, right: 56, bottom: 38, left: 68 };
  const innerW = Math.max(200, width - pad.left - pad.right);
  const innerH = Math.max(120, height - pad.top - pad.bottom);

  const primaryValues: number[] = [];
  for (const slot of slots) {
    if (slot.historical) {
      const d = slot.historical;
      if (mode === 'volume') primaryValues.push(d.unidades, d.pedidosUnicos);
      else if (mode === 'sources') primaryValues.push(d.erpFacturacion, d.shopFacturacion);
      else primaryValues.push(d.facturacionNeta, d.margenBruto);
    }
    if (showForecast && slot.forecast) {
      const fp = slot.forecast;
      if (mode === 'volume') {
        primaryValues.push(fp.unidades, fp.pedidosUnicos);
        if (fp.unidadesUpper !== null) primaryValues.push(fp.unidadesUpper);
        if (fp.unidadesLower !== null) primaryValues.push(fp.unidadesLower);
      } else if (mode === 'sources') {
        primaryValues.push(fp.erpFacturacion, fp.shopFacturacion);
        if (fp.erpUpper !== null) primaryValues.push(fp.erpUpper);
        if (fp.shopUpper !== null) primaryValues.push(fp.shopUpper);
      } else {
        primaryValues.push(fp.facturacionNeta, fp.margenBruto);
        if (fp.facturacionUpper !== null) primaryValues.push(fp.facturacionUpper);
        if (fp.facturacionLower !== null) primaryValues.push(fp.facturacionLower);
      }
    }
  }

  const rawMax = Math.max(...primaryValues, 1);
  const rawMin = Math.min(...primaryValues, 0);
  const yMax = rawMax * 1.12;
  const yMin = rawMin < 0 ? rawMin * 1.15 : 0;
  const ySpan = Math.max(1, yMax - yMin);

  const margins: number[] = [];
  for (const slot of slots) {
    if (slot.historical?.margenPorcentual !== null && slot.historical?.margenPorcentual !== undefined) {
      margins.push(slot.historical.margenPorcentual);
    }
    if (showForecast && slot.forecast?.margenPorcentual !== null && slot.forecast?.margenPorcentual !== undefined) {
      margins.push(slot.forecast.margenPorcentual);
    }
  }
  const mMax = margins.length > 0 ? Math.max(...margins, 50) : 100;
  const mMin = margins.length > 0 ? Math.min(...margins, 0) : 0;
  const mSpan = Math.max(10, mMax - mMin);

  const xAt = (i: number) =>
    slots.length === 1
      ? pad.left + innerW / 2
      : pad.left + (i / (slots.length - 1)) * innerW;

  const yAt = (val: number) =>
    pad.top + innerH - ((val - yMin) / ySpan) * innerH;

  const yMarginAt = (pct: number) =>
    pad.top + innerH - ((pct - mMin) / mSpan) * innerH;

  const buildHistoricalPath = (getter: (d: TimeSeriesPoint) => number) =>
    validData
      .map((d, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(getter(d)).toFixed(1)}`)
      .join(' ');

  const buildHistoricalMarginPath = () => {
    let cmd = '';
    validData.forEach((d, i) => {
      if (d.margenPorcentual === null) return;
      const prefix = cmd === '' ? 'M' : 'L';
      cmd += `${prefix} ${xAt(i).toFixed(1)} ${yMarginAt(d.margenPorcentual).toFixed(1)} `;
    });
    return cmd.trim();
  };

  // Indices para el trazo morado discontinuo de previsiones:
  // Anclamos desde el ultimo periodo completo (si existe) para no distorsionar con un periodo parcial
  const lastTrainSlotIdx = useMemo(() => {
    if (!showForecast || !forecast) return validData.length - 1;
    if (forecast.trainingLastPeriodKey) {
      const found = slots.findIndex((s) => s.periodKey === forecast.trainingLastPeriodKey);
      if (found >= 0) return found;
    }
    return Math.max(0, validData.length - 1);
  }, [showForecast, forecast, slots, validData.length]);

  const forecastSeriesIndices = useMemo(() => {
    if (!showForecast) return [];
    const idxs: number[] = [];
    for (let i = 0; i < slots.length; i += 1) {
      if (i === lastTrainSlotIdx || slots[i].forecast !== null) {
        idxs.push(i);
      }
    }
    return idxs;
  }, [showForecast, slots, lastTrainSlotIdx]);

  const getSlotSeriesValue = (
    idx: number,
    metric: 'facturacionNeta' | 'margenBruto' | 'unidades' | 'pedidosUnicos' | 'erpFacturacion' | 'shopFacturacion'
  ): number => {
    const s = slots[idx];
    if (idx === lastTrainSlotIdx && s.historical && !s.forecast) {
      return s.historical[metric];
    }
    if (s.forecast) return s.forecast[metric];
    if (s.historical) return s.historical[metric];
    return 0;
  };

  const buildForecastPath = (
    metric: 'facturacionNeta' | 'margenBruto' | 'unidades' | 'pedidosUnicos' | 'erpFacturacion' | 'shopFacturacion'
  ) => {
    if (forecastSeriesIndices.length < 2) return '';
    return forecastSeriesIndices
      .map(
        (idx, pos) =>
          `${pos === 0 ? 'M' : 'L'} ${xAt(idx).toFixed(1)} ${yAt(
            getSlotSeriesValue(idx, metric)
          ).toFixed(1)}`
      )
      .join(' ');
  };

  const buildForecastMarginPath = () => {
    if (forecastSeriesIndices.length < 2) return '';
    let cmd = '';
    forecastSeriesIndices.forEach((idx) => {
      const s = slots[idx];
      const pct =
        idx === lastTrainSlotIdx && s.historical && !s.forecast
          ? s.historical.margenPorcentual
          : s.forecast?.margenPorcentual ?? null;
      if (pct === null) return;
      const prefix = cmd === '' ? 'M' : 'L';
      cmd += `${prefix} ${xAt(idx).toFixed(1)} ${yMarginAt(pct).toFixed(1)} `;
    });
    return cmd.trim();
  };

  const buildBandPolygonPath = (
    upperKey: 'facturacionUpper' | 'unidadesUpper' | 'erpUpper' | 'shopUpper',
    lowerKey: 'facturacionLower' | 'unidadesLower' | 'erpLower' | 'shopLower',
    anchorMetric: 'facturacionNeta' | 'unidades' | 'erpFacturacion' | 'shopFacturacion'
  ): string => {
    if (!showForecast || !forecast?.hasUncertaintyBand) return '';
    const bandIndices = slots
      .map((s, idx) => ({ s, idx }))
      .filter(({ s }) => s.forecast !== null && s.forecast[upperKey] !== null && s.forecast[lowerKey] !== null);
    if (bandIndices.length === 0) return '';

    const anchorVal = getSlotSeriesValue(lastTrainSlotIdx, anchorMetric);
    const topPoints: string[] = [`${xAt(lastTrainSlotIdx).toFixed(1)},${yAt(anchorVal).toFixed(1)}`];
    const bottomPoints: string[] = [];

    for (const { s, idx } of bandIndices) {
      const up = s.forecast![upperKey]!;
      const lo = s.forecast![lowerKey]!;
      topPoints.push(`${xAt(idx).toFixed(1)},${yAt(up).toFixed(1)}`);
      bottomPoints.unshift(`${xAt(idx).toFixed(1)},${yAt(lo).toFixed(1)}`);
    }

    return [...topPoints, ...bottomPoints].join(' ');
  };

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => yMin + t * ySpan);
  const maxXLabels = Math.max(2, Math.floor(innerW / 92));
  const xStep = Math.max(1, Math.ceil(slots.length / maxXLabels));
  const barWidth = Math.min(24, Math.max(4, (innerW / slots.length) * 0.42));

  const hoveredSlot = hoveredIdx !== null ? slots[hoveredIdx] : null;
  const firstForecastIdx = slots.findIndex((s) => s.kind === 'forecast');

  return (
    <div ref={containerRef} className="relative w-full select-none">
      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mb-3 text-xs text-[#545D57]">
        {mode === 'financial' && (
          <>
            <span className="inline-flex items-center gap-2">
              <span className="w-3 h-3 rounded-xs bg-[#2C4A3E] inline-block" />
              Facturación neta
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="w-3 h-0.5 bg-[#B54D32] inline-block" />
              Margen bruto
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="w-3 h-0.5 border-t-2 border-dashed border-[#B57D29] inline-block" />
              Margen % (eje der.)
            </span>
          </>
        )}
        {mode === 'volume' && (
          <>
            <span className="inline-flex items-center gap-2">
              <span className="w-3 h-3 rounded-xs bg-[#2C4A3E] inline-block" />
              Unidades vendidas
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="w-3 h-0.5 bg-[#B54D32] inline-block" />
              Pedidos únicos
            </span>
          </>
        )}
        {mode === 'sources' && (
          <>
            <span className="inline-flex items-center gap-2">
              <span className="w-3 h-3 rounded-xs bg-[#2C4A3E] inline-block" />
              Facturación ERP
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="w-3 h-3 rounded-xs bg-[#B54D32] inline-block" />
              Facturación SHOP
            </span>
          </>
        )}

        {showForecast && (
          <>
            <span className="inline-flex items-center gap-2 text-[#5B21B6] font-medium">
              <span className="w-4 h-0 border-t-2 border-dashed border-[#7C3AED] inline-block" />
              {mode === 'financial'
                ? 'Previsión facturación'
                : mode === 'volume'
                  ? 'Previsión unidades'
                  : 'Previsión ERP'}
            </span>
            <span className="inline-flex items-center gap-2 text-[#7E22CE] font-medium">
              <span className="w-4 h-0 border-t-2 border-dotted border-[#A855F7] inline-block" />
              {mode === 'financial'
                ? 'Previsión margen'
                : mode === 'volume'
                  ? 'Previsión pedidos'
                  : 'Previsión SHOP'}
            </span>
            {forecast?.hasUncertaintyBand && (
              <span className="inline-flex items-center gap-2 text-[#6D28D9]">
                <span className="w-3 h-3 rounded-xs bg-[#7C3AED]/20 border border-[#7C3AED]/40 inline-block" />
                Banda 80%
              </span>
            )}
          </>
        )}
      </div>

      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className="overflow-visible block"
        onMouseLeave={() => setHoveredIdx(null)}
      >
        {/* Horizontal gridlines */}
        {yTicks.map((tick, idx) => {
          const y = yAt(tick);
          return (
            <g key={idx}>
              <line
                x1={pad.left}
                x2={pad.left + innerW}
                y1={y}
                y2={y}
                stroke="#ECE9E1"
                strokeWidth="1"
              />
              <text
                x={pad.left - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-[#6B736E] text-[11px] font-mono-tabular"
              >
                {mode === 'volume' ? formatInteger(tick) : formatCurrencyCompact(tick)}
              </text>
            </g>
          );
        })}

        {/* Zero line if negative values exist */}
        {yMin < 0 && (
          <line
            x1={pad.left}
            x2={pad.left + innerW}
            y1={yAt(0)}
            y2={yAt(0)}
            stroke="#C9C3B4"
            strokeWidth="1"
          />
        )}

        {/* Right axis labels for financial margin % */}
        {mode === 'financial' &&
          [mMin, mMin + mSpan * 0.5, mMax].map((pct, idx) => (
            <text
              key={idx}
              x={pad.left + innerW + 8}
              y={yMarginAt(pct) + 4}
              textAnchor="start"
              className="fill-[#8F6521] text-[11px] font-mono-tabular"
            >
              {pct.toFixed(0)}%
            </text>
          ))}

        {/* Uncertainty bands (drawn behind bars/lines) */}
        {showForecast && forecast?.hasUncertaintyBand && mode === 'financial' && (
          <polygon
            points={buildBandPolygonPath('facturacionUpper', 'facturacionLower', 'facturacionNeta')}
            fill="#7C3AED"
            fillOpacity={0.12}
            stroke="#7C3AED"
            strokeOpacity={0.28}
            strokeWidth="1"
          />
        )}
        {showForecast && forecast?.hasUncertaintyBand && mode === 'volume' && (
          <polygon
            points={buildBandPolygonPath('unidadesUpper', 'unidadesLower', 'unidades')}
            fill="#7C3AED"
            fillOpacity={0.12}
            stroke="#7C3AED"
            strokeOpacity={0.28}
            strokeWidth="1"
          />
        )}
        {showForecast && forecast?.hasUncertaintyBand && mode === 'sources' && (
          <>
            <polygon
              points={buildBandPolygonPath('erpUpper', 'erpLower', 'erpFacturacion')}
              fill="#7C3AED"
              fillOpacity={0.1}
            />
            <polygon
              points={buildBandPolygonPath('shopUpper', 'shopLower', 'shopFacturacion')}
              fill="#A855F7"
              fillOpacity={0.1}
            />
          </>
        )}

        {/* Vertical divider between historical and projected horizon */}
        {showForecast && firstForecastIdx > 0 && (
          <line
            x1={(xAt(firstForecastIdx - 1) + xAt(firstForecastIdx)) / 2}
            x2={(xAt(firstForecastIdx - 1) + xAt(firstForecastIdx)) / 2}
            y1={pad.top}
            y2={pad.top + innerH}
            stroke="#7C3AED"
            strokeOpacity={0.35}
            strokeWidth="1"
            strokeDasharray="3 3"
          />
        )}

        {/* Historical Bars & Solid Series */}
        {mode === 'financial' && (
          <>
            {validData.map((d, i) => {
              const isIncomplete = slots[i]?.isIncompleteHistorical;
              const zeroY = yAt(0);
              const valY = yAt(d.facturacionNeta);
              const h = Math.max(1, Math.abs(zeroY - valY));
              const topY = d.facturacionNeta >= 0 ? valY : zeroY;
              return (
                <rect
                  key={d.periodKey}
                  x={xAt(i) - barWidth / 2}
                  y={topY}
                  width={barWidth}
                  height={h}
                  rx={2}
                  fill={hoveredIdx === i ? '#223B31' : '#2C4A3E'}
                  fillOpacity={isIncomplete ? 0.42 : hoveredIdx === i ? 0.92 : 0.78}
                  stroke={isIncomplete ? '#B57D29' : 'none'}
                  strokeWidth={isIncomplete ? 1.5 : 0}
                  strokeDasharray={isIncomplete ? '3 2' : undefined}
                />
              );
            })}
            {validData.length > 1 && (
              <>
                <path
                  d={buildHistoricalPath((d) => d.margenBruto)}
                  fill="none"
                  stroke="#B54D32"
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                />
                <path
                  d={buildHistoricalMarginPath()}
                  fill="none"
                  stroke="#B57D29"
                  strokeWidth="1.75"
                  strokeDasharray="4 3"
                  strokeLinejoin="round"
                />
              </>
            )}
            {validData.map((d, i) => (
              <circle
                key={`pt-${d.periodKey}`}
                cx={xAt(i)}
                cy={yAt(d.margenBruto)}
                r={hoveredIdx === i ? 4.5 : 2.5}
                fill="#B54D32"
              />
            ))}
          </>
        )}

        {mode === 'volume' && (
          <>
            {validData.map((d, i) => {
              const isIncomplete = slots[i]?.isIncompleteHistorical;
              const zeroY = yAt(0);
              const valY = yAt(d.unidades);
              const h = Math.max(1, Math.abs(zeroY - valY));
              return (
                <rect
                  key={d.periodKey}
                  x={xAt(i) - barWidth / 2}
                  y={valY}
                  width={barWidth}
                  height={h}
                  rx={2}
                  fill="#2C4A3E"
                  fillOpacity={isIncomplete ? 0.42 : hoveredIdx === i ? 0.95 : 0.75}
                  stroke={isIncomplete ? '#B57D29' : 'none'}
                  strokeWidth={isIncomplete ? 1.5 : 0}
                  strokeDasharray={isIncomplete ? '3 2' : undefined}
                />
              );
            })}
            {validData.length > 1 && (
              <path
                d={buildHistoricalPath((d) => d.pedidosUnicos)}
                fill="none"
                stroke="#B54D32"
                strokeWidth="2.2"
              />
            )}
            {validData.map((d, i) => (
              <circle
                key={`ord-${d.periodKey}`}
                cx={xAt(i)}
                cy={yAt(d.pedidosUnicos)}
                r={hoveredIdx === i ? 4.5 : 2.5}
                fill="#B54D32"
              />
            ))}
          </>
        )}

        {mode === 'sources' && (
          <>
            {validData.map((d, i) => {
              const isIncomplete = slots[i]?.isIncompleteHistorical;
              const halfW = Math.max(3, barWidth * 0.48);
              const zeroY = yAt(0);
              const erpY = yAt(d.erpFacturacion);
              const shopY = yAt(d.shopFacturacion);
              return (
                <g key={d.periodKey}>
                  <rect
                    x={xAt(i) - halfW - 1}
                    y={Math.min(erpY, zeroY)}
                    width={halfW}
                    height={Math.max(1, Math.abs(zeroY - erpY))}
                    rx={1.5}
                    fill="#2C4A3E"
                    fillOpacity={isIncomplete ? 0.45 : hoveredIdx === i ? 0.98 : 0.85}
                    stroke={isIncomplete ? '#B57D29' : 'none'}
                    strokeWidth={isIncomplete ? 1 : 0}
                  />
                  <rect
                    x={xAt(i) + 1}
                    y={Math.min(shopY, zeroY)}
                    width={halfW}
                    height={Math.max(1, Math.abs(zeroY - shopY))}
                    rx={1.5}
                    fill="#B54D32"
                    fillOpacity={isIncomplete ? 0.45 : hoveredIdx === i ? 0.98 : 0.85}
                    stroke={isIncomplete ? '#B57D29' : 'none'}
                    strokeWidth={isIncomplete ? 1 : 0}
                  />
                </g>
              );
            })}
          </>
        )}

        {/* Dashed Purple Statistical Forecast Lines */}
        {showForecast && mode === 'financial' && (
          <>
            <path
              d={buildForecastPath('facturacionNeta')}
              fill="none"
              stroke="#7C3AED"
              strokeWidth="2.4"
              strokeDasharray="6 4"
              strokeLinejoin="round"
            />
            <path
              d={buildForecastPath('margenBruto')}
              fill="none"
              stroke="#A855F7"
              strokeWidth="2"
              strokeDasharray="4 3"
              strokeLinejoin="round"
            />
            <path
              d={buildForecastMarginPath()}
              fill="none"
              stroke="#9333EA"
              strokeWidth="1.6"
              strokeDasharray="2 3"
              strokeLinejoin="round"
            />
            {forecastSeriesIndices.slice(1).map((idx) => {
              const s = slots[idx];
              if (!s.forecast) return null;
              return (
                <g key={`fpt-${s.periodKey}`}>
                  <circle
                    cx={xAt(idx)}
                    cy={yAt(s.forecast.facturacionNeta)}
                    r={hoveredIdx === idx ? 4.5 : 3}
                    fill="#FAF9F5"
                    stroke="#7C3AED"
                    strokeWidth="2"
                  />
                  <circle
                    cx={xAt(idx)}
                    cy={yAt(s.forecast.margenBruto)}
                    r={hoveredIdx === idx ? 4 : 2.5}
                    fill="#FAF9F5"
                    stroke="#A855F7"
                    strokeWidth="1.8"
                  />
                </g>
              );
            })}
          </>
        )}

        {showForecast && mode === 'volume' && (
          <>
            <path
              d={buildForecastPath('unidades')}
              fill="none"
              stroke="#7C3AED"
              strokeWidth="2.4"
              strokeDasharray="6 4"
              strokeLinejoin="round"
            />
            <path
              d={buildForecastPath('pedidosUnicos')}
              fill="none"
              stroke="#A855F7"
              strokeWidth="2"
              strokeDasharray="4 3"
              strokeLinejoin="round"
            />
            {forecastSeriesIndices.slice(1).map((idx) => {
              const s = slots[idx];
              if (!s.forecast) return null;
              return (
                <g key={`fv-${s.periodKey}`}>
                  <circle
                    cx={xAt(idx)}
                    cy={yAt(s.forecast.unidades)}
                    r={hoveredIdx === idx ? 4.5 : 3}
                    fill="#FAF9F5"
                    stroke="#7C3AED"
                    strokeWidth="2"
                  />
                  <circle
                    cx={xAt(idx)}
                    cy={yAt(s.forecast.pedidosUnicos)}
                    r={hoveredIdx === idx ? 4 : 2.5}
                    fill="#FAF9F5"
                    stroke="#A855F7"
                    strokeWidth="1.8"
                  />
                </g>
              );
            })}
          </>
        )}

        {showForecast && mode === 'sources' && (
          <>
            <path
              d={buildForecastPath('erpFacturacion')}
              fill="none"
              stroke="#7C3AED"
              strokeWidth="2.4"
              strokeDasharray="6 4"
              strokeLinejoin="round"
            />
            <path
              d={buildForecastPath('shopFacturacion')}
              fill="none"
              stroke="#A855F7"
              strokeWidth="2.2"
              strokeDasharray="4 3"
              strokeLinejoin="round"
            />
            {forecastSeriesIndices.slice(1).map((idx) => {
              const s = slots[idx];
              if (!s.forecast) return null;
              return (
                <g key={`fs-${s.periodKey}`}>
                  <circle
                    cx={xAt(idx)}
                    cy={yAt(s.forecast.erpFacturacion)}
                    r={hoveredIdx === idx ? 4.5 : 3}
                    fill="#FAF9F5"
                    stroke="#7C3AED"
                    strokeWidth="2"
                  />
                  <circle
                    cx={xAt(idx)}
                    cy={yAt(s.forecast.shopFacturacion)}
                    r={hoveredIdx === idx ? 4.5 : 3}
                    fill="#FAF9F5"
                    stroke="#A855F7"
                    strokeWidth="1.8"
                  />
                </g>
              );
            })}
          </>
        )}

        {/* X Axis labels */}
        {slots.map((s, i) => {
          if (i % xStep !== 0 && i !== slots.length - 1) return null;
          return (
            <text
              key={`x-${s.periodKey}-${s.kind}`}
              x={xAt(i)}
              y={height - 10}
              textAnchor="middle"
              className={`text-[11px] ${
                s.kind === 'forecast' ? 'fill-[#6D28D9] font-medium' : 'fill-[#6B736E]'
              }`}
            >
              {s.periodLabel}
            </text>
          );
        })}

        {/* Hover crosshair & invisible hit targets */}
        {hoveredIdx !== null && (
          <line
            x1={xAt(hoveredIdx)}
            x2={xAt(hoveredIdx)}
            y1={pad.top}
            y2={pad.top + innerH}
            stroke={hoveredSlot?.kind === 'forecast' ? '#7C3AED' : '#9C9688'}
            strokeWidth="1"
            strokeDasharray="3 3"
          />
        )}

        {slots.map((s, i) => {
          const stepW = slots.length > 1 ? innerW / (slots.length - 1) : innerW;
          return (
            <rect
              key={`hit-${s.periodKey}-${s.kind}`}
              x={Math.max(pad.left, xAt(i) - stepW / 2)}
              y={pad.top}
              width={stepW}
              height={innerH}
              fill="transparent"
              onMouseEnter={() => setHoveredIdx(i)}
            />
          );
        })}
      </svg>

      {/* Interactive Hover Tooltip */}
      {hoveredSlot && hoveredIdx !== null && (
        <div
          className="pointer-events-none absolute top-8 z-20 bg-[#1A211D] text-white rounded-lg shadow-lg px-3.5 py-2.5 text-xs min-w-[228px] border border-white/10"
          style={{
            left:
              xAt(hoveredIdx) > width * 0.62
                ? Math.max(8, xAt(hoveredIdx) - 246)
                : Math.min(width - 238, xAt(hoveredIdx) + 14),
          }}
        >
          <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-white/15">
            <span className="font-semibold text-[#F2EFE9]">{hoveredSlot.periodLabel}</span>
            {hoveredSlot.kind === 'forecast' ? (
              <span className="text-[10px] font-semibold text-[#C4B5FD]">PREVISIÓN</span>
            ) : hoveredSlot.isIncompleteHistorical ? (
              <span className="text-[10px] font-semibold text-[#FCD34D]">INCOMPLETO</span>
            ) : null}
          </div>

          {hoveredSlot.historical && (
            <div className="space-y-1 font-mono-tabular">
              {mode === 'sources' ? (
                <>
                  <div className="flex justify-between gap-4">
                    <span className="text-[#B8C4BC]">Facturación ERP:</span>
                    <span>{formatCurrency(hoveredSlot.historical.erpFacturacion)}</span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-[#E6AEA0]">Facturación SHOP:</span>
                    <span>{formatCurrency(hoveredSlot.historical.shopFacturacion)}</span>
                  </div>
                  <div className="flex justify-between gap-4 pt-1 border-t border-white/10">
                    <span className="text-[#D4D0C5]">Total periodo:</span>
                    <span>{formatCurrency(hoveredSlot.historical.facturacionNeta)}</span>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex justify-between gap-4">
                    <span className="text-[#B8C4BC]">Facturación neta:</span>
                    <span>{formatCurrency(hoveredSlot.historical.facturacionNeta)}</span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-[#E6AEA0]">Margen bruto:</span>
                    <span>{formatCurrency(hoveredSlot.historical.margenBruto)}</span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-[#E7C687]">Margen %:</span>
                    <span>{formatPercent(hoveredSlot.historical.margenPorcentual)}</span>
                  </div>
                  <div className="flex justify-between gap-4 pt-1 border-t border-white/10">
                    <span className="text-[#D4D0C5]">Pedidos / Uds.:</span>
                    <span>
                      {formatInteger(hoveredSlot.historical.pedidosUnicos)} /{' '}
                      {formatInteger(hoveredSlot.historical.unidades)}
                    </span>
                  </div>
                </>
              )}

              {hoveredSlot.isIncompleteHistorical && hoveredSlot.forecast && (
                <div className="pt-1 mt-1 border-t border-white/15 text-[11px] text-[#DDD6FE]">
                  Esperado mes completo:{' '}
                  {mode === 'volume'
                    ? `${formatInteger(hoveredSlot.forecast.unidades)} uds.`
                    : formatCurrency(hoveredSlot.forecast.facturacionNeta)}
                </div>
              )}
            </div>
          )}

          {hoveredSlot.kind === 'forecast' && hoveredSlot.forecast && (
            <div className="space-y-1 font-mono-tabular">
              {mode === 'sources' ? (
                <>
                  <div className="flex justify-between gap-4">
                    <span className="text-[#C4B5FD]">ERP previsto:</span>
                    <span>{formatCurrency(hoveredSlot.forecast.erpFacturacion)}</span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-[#E9D5FF]">SHOP previsto:</span>
                    <span>{formatCurrency(hoveredSlot.forecast.shopFacturacion)}</span>
                  </div>
                  <div className="flex justify-between gap-4 pt-1 border-t border-white/10">
                    <span className="text-[#D4D0C5]">Total agregado:</span>
                    <span>{formatCurrency(hoveredSlot.forecast.facturacionNeta)}</span>
                  </div>
                </>
              ) : mode === 'volume' ? (
                <>
                  <div className="flex justify-between gap-4">
                    <span className="text-[#C4B5FD]">Unidades previstas:</span>
                    <span>{formatInteger(hoveredSlot.forecast.unidades)}</span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-[#E9D5FF]">Pedidos previstos:</span>
                    <span>{formatInteger(hoveredSlot.forecast.pedidosUnicos)}</span>
                  </div>
                  {hoveredSlot.forecast.unidadesLower !== null &&
                    hoveredSlot.forecast.unidadesUpper !== null && (
                      <div className="flex justify-between gap-4 pt-1 border-t border-white/10 text-[11px] text-[#DDD6FE]">
                        <span>Banda 80%:</span>
                        <span>
                          {formatInteger(hoveredSlot.forecast.unidadesLower)} –{' '}
                          {formatInteger(hoveredSlot.forecast.unidadesUpper)}
                        </span>
                      </div>
                    )}
                </>
              ) : (
                <>
                  <div className="flex justify-between gap-4">
                    <span className="text-[#C4B5FD]">Facturación prev.:</span>
                    <span>{formatCurrency(hoveredSlot.forecast.facturacionNeta)}</span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-[#B8C4BC]">Coste previsto:</span>
                    <span>{formatCurrency(hoveredSlot.forecast.costeTotal)}</span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-[#E9D5FF]">Margen bruto prev.:</span>
                    <span>{formatCurrency(hoveredSlot.forecast.margenBruto)}</span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-[#DDD6FE]">Margen % prev.:</span>
                    <span>{formatPercent(hoveredSlot.forecast.margenPorcentual)}</span>
                  </div>
                  {hoveredSlot.forecast.facturacionLower !== null &&
                    hoveredSlot.forecast.facturacionUpper !== null && (
                      <div className="flex justify-between gap-4 pt-1 border-t border-white/10 text-[11px] text-[#DDD6FE]">
                        <span>Banda 80% fact.:</span>
                        <span>
                          {formatCurrencyCompact(hoveredSlot.forecast.facturacionLower)} –{' '}
                          {formatCurrencyCompact(hoveredSlot.forecast.facturacionUpper)}
                        </span>
                      </div>
                    )}
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface HorizontalBarItem {
  label: string;
  secondary?: string;
  value: number;
  formattedValue: string;
  extraText?: string;
  accent?: 'olive' | 'terracotta' | 'ochre';
}

interface HorizontalBarListProps {
  items: HorizontalBarItem[];
  emptyMessage?: string;
}

export const HorizontalBarList: React.FC<HorizontalBarListProps> = ({
  items,
  emptyMessage = 'Sin datos disponibles para este desglose.',
}) => {
  if (items.length === 0) {
    return (
      <div className="py-8 text-center text-sm text-[#545D57] border border-dashed border-[#E2DFD5] rounded-lg">
        {emptyMessage}
      </div>
    );
  }

  const maxVal = Math.max(...items.map((i) => Math.max(0, i.value)), 1);

  return (
    <div className="space-y-3">
      {items.map((item, idx) => {
        const pct = Math.max(0, Math.min(100, (item.value / maxVal) * 100));
        const barColor =
          item.accent === 'terracotta'
            ? 'bg-[#B54D32]'
            : item.accent === 'ochre'
              ? 'bg-[#B57D29]'
              : 'bg-[#2C4A3E]';

        return (
          <div key={`${item.label}-${idx}`} className="space-y-1">
            <div className="flex items-baseline justify-between gap-3 text-xs">
              <div className="min-w-0 flex items-baseline gap-2">
                <span className="font-medium text-[#1A211D] truncate" title={item.label}>
                  {item.label}
                </span>
                {item.secondary ? (
                  <span className="text-[#6B736E] truncate shrink-0">{item.secondary}</span>
                ) : null}
              </div>
              <div className="flex items-baseline gap-2.5 shrink-0 font-mono-tabular">
                {item.extraText ? (
                  <span className="text-[11px] text-[#6B736E]">{item.extraText}</span>
                ) : null}
                <span className="font-semibold text-[#1A211D]">{item.formattedValue}</span>
              </div>
            </div>
            <div className="h-2 w-full bg-[#EFEDE6] rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full ${barColor} transition-all duration-200`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};
