import React, { useMemo, useState } from 'react';
import { ArrowDownUp } from 'lucide-react';
import {
  AggregatedMetrics,
  Granularity,
  VentaIntegradaRow,
} from '../../types/bigquery';
import { computeTimeSeries, TimeSeriesPoint } from '../../utils/analytics';
import {
  formatCurrency,
  formatInteger,
  formatPercent,
} from '../../utils/format';
import {
  ForecastHorizonMonths,
  ForecastResult,
} from '../../utils/forecasting';
import { TimeSeriesChart } from '../Charts';
import {
  ForecastControlsBar,
  ForecastMethodologyNote,
} from '../ForecastControls';

interface TimeEvolutionViewProps {
  rows: VentaIntegradaRow[];
  metrics: AggregatedMetrics;
  granularity: Granularity;
  forecast: ForecastResult;
  onToggleForecast: (enabled: boolean) => void;
  onChangeForecastHorizon: (horizon: ForecastHorizonMonths) => void;
}

type SortKey =
  | 'periodKey'
  | 'pedidosUnicos'
  | 'clientesUnicos'
  | 'unidades'
  | 'facturacionNeta'
  | 'costeTotal'
  | 'margenBruto'
  | 'margenPorcentual';

export const TimeEvolutionView: React.FC<TimeEvolutionViewProps> = ({
  rows,
  metrics,
  granularity,
  forecast,
  onToggleForecast,
  onChangeForecastHorizon,
}) => {
  const [chartMode, setChartMode] = useState<'financial' | 'volume' | 'sources'>('financial');
  const [sortKey, setSortKey] = useState<SortKey>('periodKey');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const series = useMemo(
    () => computeTimeSeries(rows, granularity),
    [rows, granularity]
  );

  const sortedRows = useMemo(() => {
    const copy = [...series];
    copy.sort((a: TimeSeriesPoint, b: TimeSeriesPoint) => {
      let cmp = 0;
      if (sortKey === 'periodKey') {
        cmp = a.periodKey.localeCompare(b.periodKey);
      } else {
        const av = a[sortKey] ?? -Infinity;
        const bv = b[sortKey] ?? -Infinity;
        cmp = av - bv;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [series, sortKey, sortDir]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'periodKey' ? 'desc' : 'desc');
    }
  };

  const granularityLabel =
    granularity === 'day' ? 'Diaria' : granularity === 'week' ? 'Semanal' : 'Mensual';

  return (
    <div className="space-y-5">
      {/* Interactive Time Series Chart Card */}
      <div className="bg-white border border-[#E2DFD5] rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-[#1A211D]">
              Serie temporal ({granularityLabel})
            </h3>
            <p className="text-xs text-[#6B736E]">
              {series.length} periodos con actividad · El margen % se calcula sobre importes agregados de cada periodo
            </p>
          </div>

          <div className="inline-flex rounded-md border border-[#D5D1C7] bg-[#FAF9F5] p-0.5">
            {[
              { id: 'financial' as const, label: 'Facturación y margen' },
              { id: 'volume' as const, label: 'Unidades y pedidos' },
              { id: 'sources' as const, label: 'ERP vs. SHOP' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setChartMode(m.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  chartMode === m.id
                    ? 'bg-[#2C4A3E] text-white'
                    : 'text-[#545D57] hover:text-[#1A211D]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <ForecastControlsBar
          forecast={forecast}
          onToggleEnabled={onToggleForecast}
          onChangeHorizon={onChangeForecastHorizon}
        />

        <TimeSeriesChart
          data={series}
          height={330}
          mode={chartMode}
          forecast={forecast}
        />

        <ForecastMethodologyNote forecast={forecast} mode={chartMode} />
      </div>

      {/* Period Summary Table */}
      <div className="bg-white border border-[#E2DFD5] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#ECE9E1] flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-[#1A211D]">
              Tabla resumen por periodo
            </h3>
            <p className="text-[11px] text-[#6B736E]">
              Haz clic en cualquier cabecera para ordenar la serie
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#FAF9F5] text-[#545D57] border-b border-[#ECE9E1]">
              <tr>
                {(
                  [
                    { key: 'periodKey', label: 'Periodo', align: 'left' },
                    { key: 'pedidosUnicos', label: 'Pedidos únicos', align: 'right' },
                    { key: 'clientesUnicos', label: 'Clientes únicos', align: 'right' },
                    { key: 'unidades', label: 'Unidades', align: 'right' },
                    { key: 'facturacionNeta', label: 'Facturación neta', align: 'right' },
                    { key: 'costeTotal', label: 'Coste total', align: 'right' },
                    { key: 'margenBruto', label: 'Margen bruto', align: 'right' },
                    { key: 'margenPorcentual', label: 'Margen %', align: 'right' },
                  ] as Array<{ key: SortKey; label: string; align: 'left' | 'right' }>
                ).map((col) => (
                  <th
                    key={col.key}
                    className={`font-medium px-4 py-2.5 whitespace-nowrap ${
                      col.align === 'right' ? 'text-right' : 'text-left'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleSort(col.key)}
                      className="inline-flex items-center gap-1 hover:text-[#1A211D] cursor-pointer"
                    >
                      <span>{col.label}</span>
                      <ArrowDownUp className="w-3 h-3 opacity-60" />
                    </button>
                  </th>
                ))}
                <th className="text-right font-medium px-4 py-2.5 whitespace-nowrap">
                  Ticket medio
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE9E1]">
              {sortedRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-[#6B736E]">
                    No existen registros para los filtros seleccionados.
                  </td>
                </tr>
              ) : (
                sortedRows.map((row) => (
                  <tr key={row.periodKey} className="hover:bg-[#FAF9F5]">
                    <td className="px-4 py-2.5 font-medium text-[#1A211D] whitespace-nowrap">
                      {row.periodLabel}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono-tabular">
                      {formatInteger(row.pedidosUnicos)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono-tabular">
                      {formatInteger(row.clientesUnicos)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono-tabular">
                      {formatInteger(row.unidades)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono-tabular font-semibold">
                      {formatCurrency(row.facturacionNeta)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono-tabular text-[#545D57]">
                      {formatCurrency(row.costeTotal)}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono-tabular font-semibold ${
                        row.margenBruto >= 0 ? 'text-[#2C4A3E]' : 'text-[#B54D32]'
                      }`}
                    >
                      {formatCurrency(row.margenBruto)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono-tabular">
                      {formatPercent(row.margenPorcentual)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono-tabular text-[#545D57]">
                      {formatCurrency(row.ticketMedio)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {sortedRows.length > 0 && (
              <tfoot className="bg-[#FAF9F5] border-t border-[#D5D1C7] font-semibold">
                <tr>
                  <td className="px-4 py-2.5 text-[#1A211D]">Total selección</td>
                  <td className="px-4 py-2.5 text-right font-mono-tabular">
                    {formatInteger(metrics.pedidosUnicos)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono-tabular">
                    {formatInteger(metrics.clientesUnicos)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono-tabular">
                    {formatInteger(metrics.unidades)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono-tabular">
                    {formatCurrency(metrics.facturacionNeta)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono-tabular">
                    {formatCurrency(metrics.costeTotal)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono-tabular text-[#2C4A3E]">
                    {formatCurrency(metrics.margenBruto)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono-tabular">
                    {formatPercent(metrics.margenPorcentual)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono-tabular">
                    {formatCurrency(metrics.ticketMedio)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
};
