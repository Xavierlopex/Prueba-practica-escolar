import React, { useMemo } from 'react';
import { ArrowRight } from 'lucide-react';
import {
  AggregatedMetrics,
  Granularity,
  NavSection,
  VentaIntegradaRow,
} from '../../types/bigquery';
import {
  computeClientRows,
  computeDimensionBreakdown,
  computeProductRows,
  computeSourceComparison,
  computeTimeSeries,
} from '../../utils/analytics';
import {
  formatCurrency,
  formatInteger,
  formatPercent,
} from '../../utils/format';
import {
  ForecastHorizonMonths,
  ForecastResult,
} from '../../utils/forecasting';
import { KpiCard } from '../KpiCard';
import { HorizontalBarList, TimeSeriesChart } from '../Charts';
import {
  ForecastControlsBar,
  ForecastMethodologyNote,
} from '../ForecastControls';

interface ExecutiveDashboardProps {
  rows: VentaIntegradaRow[];
  metrics: AggregatedMetrics;
  granularity: Granularity;
  onNavigate: (section: NavSection) => void;
  forecast: ForecastResult;
  onToggleForecast: (enabled: boolean) => void;
  onChangeForecastHorizon: (horizon: ForecastHorizonMonths) => void;
}

export const ExecutiveDashboard: React.FC<ExecutiveDashboardProps> = ({
  rows,
  metrics,
  granularity,
  onNavigate,
  forecast,
  onToggleForecast,
  onChangeForecastHorizon,
}) => {
  const timeSeries = useMemo(
    () => computeTimeSeries(rows, granularity),
    [rows, granularity]
  );

  const sources = useMemo(() => computeSourceComparison(rows), [rows]);
  const channels = useMemo(
    () => computeDimensionBreakdown(rows, 'canal_comercial').slice(0, 6),
    [rows]
  );
  const topProducts = useMemo(() => computeProductRows(rows).slice(0, 5), [rows]);
  const topClients = useMemo(() => computeClientRows(rows).slice(0, 5), [rows]);

  const erp = sources.find((s) => s.origenSistema === 'ERP');
  const shop = sources.find((s) => s.origenSistema === 'SHOP');
  const totalMix = (erp?.facturacionNeta ?? 0) + (shop?.facturacionNeta ?? 0);
  const erpPct = totalMix > 0 ? ((erp?.facturacionNeta ?? 0) / totalMix) * 100 : 0;
  const shopPct = totalMix > 0 ? ((shop?.facturacionNeta ?? 0) / totalMix) * 100 : 0;

  return (
    <div className="space-y-6">
      {/* 8 Core KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-4 gap-3.5">
        <KpiCard
          label="Facturación neta"
          value={formatCurrency(metrics.facturacionNeta)}
          subtext={`${formatInteger(metrics.registros)} líneas de venta`}
          emphasis="olive"
        />
        <KpiCard
          label="Coste total"
          value={formatCurrency(metrics.costeTotal)}
          subtext="SUM(coste_total) agregado"
        />
        <KpiCard
          label="Margen bruto"
          value={formatCurrency(metrics.margenBruto)}
          subtext="Facturación neta − Coste total"
          emphasis={metrics.margenBruto >= 0 ? 'olive' : 'terracotta'}
        />
        <KpiCard
          label="Margen % agregado"
          value={formatPercent(metrics.margenPorcentual)}
          subtext="Sobre importes agregados"
          emphasis={
            metrics.margenPorcentual !== null && metrics.margenPorcentual < 15
              ? 'terracotta'
              : 'olive'
          }
        />
        <KpiCard
          label="Pedidos únicos"
          value={formatInteger(metrics.pedidosUnicos)}
          subtext="Clave (origen_sistema, id_pedido_origen)"
        />
        <KpiCard
          label="Clientes únicos"
          value={formatInteger(metrics.clientesUnicos)}
          subtext="Clave (origen_sistema, id_cliente_origen)"
        />
        <KpiCard
          label="Unidades vendidas"
          value={formatInteger(metrics.unidades)}
          subtext="SUM(unidades)"
        />
        <KpiCard
          label="Ticket medio"
          value={formatCurrency(metrics.ticketMedio)}
          subtext="Facturación neta / Pedidos únicos"
        />
      </div>

      {/* Main Chart + Source Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-8 bg-white border border-[#E2DFD5] rounded-lg p-5 flex flex-col justify-between space-y-3">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-[#1A211D]">
                  Evolución de facturación neta y margen
                </h3>
                <p className="text-xs text-[#6B736E]">
                  Agrupación temporal por{' '}
                  {granularity === 'day' ? 'día' : granularity === 'week' ? 'semana' : 'mes'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('temporal')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#2C4A3E] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Ver detalle temporal
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <ForecastControlsBar
              forecast={forecast}
              onToggleEnabled={onToggleForecast}
              onChangeHorizon={onChangeForecastHorizon}
            />
          </div>
          <div>
            <TimeSeriesChart
              data={timeSeries}
              height={280}
              mode="financial"
              forecast={forecast}
            />
            <ForecastMethodologyNote forecast={forecast} mode="financial" />
          </div>
        </div>

        <div className="lg:col-span-4 bg-white border border-[#E2DFD5] rounded-lg p-5 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[#1A211D]">
                  Peso por origen (ERP vs. SHOP)
                </h3>
                <p className="text-xs text-[#6B736E]">
                  Contribución sobre facturación neta
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('fuentes')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#2C4A3E] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Comparar
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Dual share bar */}
            <div className="space-y-2">
              <div className="h-3 w-full rounded-full overflow-hidden bg-[#EFEDE6] flex">
                <div
                  className="bg-[#2C4A3E] h-full transition-all duration-200"
                  style={{ width: `${erpPct}%` }}
                  title={`ERP: ${formatPercent(erpPct)}`}
                />
                <div
                  className="bg-[#B54D32] h-full transition-all duration-200"
                  style={{ width: `${shopPct}%` }}
                  title={`SHOP: ${formatPercent(shopPct)}`}
                />
              </div>
              <div className="flex justify-between text-xs font-mono-tabular">
                <span className="text-[#2C4A3E] font-semibold">
                  ERP · {formatPercent(erpPct)}
                </span>
                <span className="text-[#B54D32] font-semibold">
                  SHOP · {formatPercent(shopPct)}
                </span>
              </div>
            </div>

            {/* Source breakdown rows */}
            <div className="divide-y divide-[#ECE9E1] border-t border-[#ECE9E1]">
              {sources.map((src) => (
                <div key={src.origenSistema} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-semibold text-[#1A211D]">{src.origenSistema}</div>
                    <div className="text-[11px] text-[#6B736E] font-mono-tabular">
                      {formatInteger(src.pedidosUnicos)} ped. · {formatInteger(src.clientesUnicos)} cli.
                    </div>
                  </div>
                  <div className="text-right font-mono-tabular">
                    <div className="font-semibold text-[#1A211D]">
                      {formatCurrency(src.facturacionNeta)}
                    </div>
                    <div className="text-[11px] text-[#6B736E]">
                      Margen {formatPercent(src.margenPorcentual)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Top Channels */}
          <div className="pt-3 border-t border-[#ECE9E1] space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold text-[#1A211D]">
                Principales canales comerciales
              </h4>
              <button
                type="button"
                onClick={() => onNavigate('canales')}
                className="text-[11px] font-semibold text-[#2C4A3E] hover:underline cursor-pointer"
              >
                Ver geografía
              </button>
            </div>
            <HorizontalBarList
              items={channels.map((ch) => ({
                label: ch.label,
                value: ch.facturacionNeta,
                formattedValue: formatCurrency(ch.facturacionNeta),
                extraText: formatPercent(ch.shareFacturacion),
                accent: ch.isMissing ? 'ochre' : 'olive',
              }))}
            />
          </div>
        </div>
      </div>

      {/* Bottom Top Products & Top Clients Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Top 5 Productos */}
        <div className="bg-white border border-[#E2DFD5] rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#ECE9E1] flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-[#1A211D]">
                Top 5 productos por facturación
              </h3>
              <p className="text-[11px] text-[#6B736E]">
                Referencia, sistema origen y margen agregado
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('productos')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#2C4A3E] hover:underline cursor-pointer"
            >
              Ver catálogo
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#FAF9F5] text-[#545D57] border-b border-[#ECE9E1]">
                <tr>
                  <th className="text-left font-medium px-4 py-2.5">Producto</th>
                  <th className="text-left font-medium px-3 py-2.5">Origen</th>
                  <th className="text-right font-medium px-3 py-2.5">Uds.</th>
                  <th className="text-right font-medium px-3 py-2.5">Facturación</th>
                  <th className="text-right font-medium px-4 py-2.5">Margen %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECE9E1]">
                {topProducts.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-[#6B736E]">
                      Sin productos para los filtros activos.
                    </td>
                  </tr>
                ) : (
                  topProducts.map((p) => (
                    <tr key={p.compositeKey} className="hover:bg-[#FAF9F5]">
                      <td className="px-4 py-2.5 max-w-[220px]">
                        <div className="font-medium text-[#1A211D] truncate" title={p.nombreProducto}>
                          {p.nombreProducto}
                        </div>
                        <div className="text-[11px] text-[#6B736E] font-mono-tabular">
                          {p.codigoProductoComun ?? p.codigoProductoOrigen ?? '—'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono-tabular text-[#545D57]">
                        {p.origenSistema}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-tabular">
                        {formatInteger(p.unidades)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-tabular font-semibold">
                        {formatCurrency(p.facturacionNeta)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono-tabular">
                        {formatPercent(p.margenPorcentual)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Top 5 Clientes */}
        <div className="bg-white border border-[#E2DFD5] rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#ECE9E1] flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-[#1A211D]">
                Top 5 clientes por facturación
              </h3>
              <p className="text-[11px] text-[#6B736E]">
                Agrupado por (origen_sistema, id_cliente_origen)
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('clientes')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#2C4A3E] hover:underline cursor-pointer"
            >
              Ver clientes
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#FAF9F5] text-[#545D57] border-b border-[#ECE9E1]">
                <tr>
                  <th className="text-left font-medium px-4 py-2.5">Cliente</th>
                  <th className="text-left font-medium px-3 py-2.5">Origen</th>
                  <th className="text-right font-medium px-3 py-2.5">Pedidos</th>
                  <th className="text-right font-medium px-3 py-2.5">Facturación</th>
                  <th className="text-right font-medium px-4 py-2.5">Margen %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECE9E1]">
                {topClients.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-[#6B736E]">
                      Sin clientes para los filtros activos.
                    </td>
                  </tr>
                ) : (
                  topClients.map((c) => (
                    <tr key={c.compositeKey} className="hover:bg-[#FAF9F5]">
                      <td className="px-4 py-2.5 max-w-[220px]">
                        <div className="font-medium text-[#1A211D] truncate" title={c.nombreCliente}>
                          {c.nombreCliente}
                        </div>
                        <div className="text-[11px] text-[#6B736E] font-mono-tabular truncate">
                          {c.idClienteOrigen}
                          {c.emailCliente ? ` · ${c.emailCliente}` : ''}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono-tabular text-[#545D57]">
                        {c.origenSistema}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-tabular">
                        {formatInteger(c.pedidosUnicos)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-tabular font-semibold">
                        {formatCurrency(c.facturacionNeta)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono-tabular">
                        {formatPercent(c.margenPorcentual)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
