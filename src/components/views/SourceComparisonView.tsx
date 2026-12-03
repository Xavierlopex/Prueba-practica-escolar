import React, { useMemo } from 'react';
import { Granularity, VentaIntegradaRow } from '../../types/bigquery';
import {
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
import { TimeSeriesChart } from '../Charts';
import {
  ForecastControlsBar,
  ForecastMethodologyNote,
} from '../ForecastControls';

interface SourceComparisonViewProps {
  rows: VentaIntegradaRow[];
  granularity: Granularity;
  forecast: ForecastResult;
  onToggleForecast: (enabled: boolean) => void;
  onChangeForecastHorizon: (horizon: ForecastHorizonMonths) => void;
}

export const SourceComparisonView: React.FC<SourceComparisonViewProps> = ({
  rows,
  granularity,
  forecast,
  onToggleForecast,
  onChangeForecastHorizon,
}) => {
  const sources = useMemo(() => computeSourceComparison(rows), [rows]);
  const timeSeries = useMemo(
    () => computeTimeSeries(rows, granularity),
    [rows, granularity]
  );

  const erp = sources.find((s) => s.origenSistema === 'ERP');
  const shop = sources.find((s) => s.origenSistema === 'SHOP');

  const metricRows: Array<{
    label: string;
    erpVal: string;
    shopVal: string;
    highlight?: boolean;
  }> = [
    {
      label: 'Facturación neta (SUM importe_neto)',
      erpVal: formatCurrency(erp?.facturacionNeta ?? 0),
      shopVal: formatCurrency(shop?.facturacionNeta ?? 0),
      highlight: true,
    },
    {
      label: 'Cuota sobre facturación total',
      erpVal: formatPercent(erp?.shareFacturacion ?? 0),
      shopVal: formatPercent(shop?.shareFacturacion ?? 0),
    },
    {
      label: 'Coste total (SUM coste_total)',
      erpVal: formatCurrency(erp?.costeTotal ?? 0),
      shopVal: formatCurrency(shop?.costeTotal ?? 0),
    },
    {
      label: 'Margen bruto agregado',
      erpVal: formatCurrency(erp?.margenBruto ?? 0),
      shopVal: formatCurrency(shop?.margenBruto ?? 0),
      highlight: true,
    },
    {
      label: 'Margen % agregado',
      erpVal: formatPercent(erp?.margenPorcentual ?? null),
      shopVal: formatPercent(shop?.margenPorcentual ?? null),
      highlight: true,
    },
    {
      label: 'Pedidos únicos (origen_sistema, id_pedido_origen)',
      erpVal: formatInteger(erp?.pedidosUnicos ?? 0),
      shopVal: formatInteger(shop?.pedidosUnicos ?? 0),
    },
    {
      label: 'Clientes únicos (origen_sistema, id_cliente_origen)',
      erpVal: formatInteger(erp?.clientesUnicos ?? 0),
      shopVal: formatInteger(shop?.clientesUnicos ?? 0),
    },
    {
      label: 'Unidades vendidas (SUM unidades)',
      erpVal: formatInteger(erp?.unidades ?? 0),
      shopVal: formatInteger(shop?.unidades ?? 0),
    },
    {
      label: 'Ticket medio (Facturación / Pedidos)',
      erpVal: formatCurrency(erp?.ticketMedio ?? null),
      shopVal: formatCurrency(shop?.ticketMedio ?? null),
    },
    {
      label: 'Líneas / registros en vista',
      erpVal: formatInteger(erp?.registros ?? 0),
      shopVal: formatInteger(shop?.registros ?? 0),
    },
    {
      label: 'Cobertura de email_cliente',
      erpVal: `${formatPercent(erp?.porcentajeConEmail ?? 0)} (${formatInteger(erp?.registrosConEmail ?? 0)} reg.)`,
      shopVal: `${formatPercent(shop?.porcentajeConEmail ?? 0)} (${formatInteger(shop?.registrosConEmail ?? 0)} reg.)`,
    },
    {
      label: 'Cobertura de region_provincia informada',
      erpVal: formatPercent(erp?.porcentajeRegionesInformadas ?? 0),
      shopVal: formatPercent(shop?.porcentajeRegionesInformadas ?? 0),
    },
    {
      label: 'Cobertura de codigo_producto_comun',
      erpVal: formatPercent(erp?.porcentajeCodigoComun ?? 0),
      shopVal: formatPercent(shop?.porcentajeCodigoComun ?? 0),
    },
  ];

  const maxFact = Math.max(erp?.facturacionNeta ?? 0, shop?.facturacionNeta ?? 0, 1);
  const maxMargen = Math.max(erp?.margenBruto ?? 0, shop?.margenBruto ?? 0, 1);
  const maxPedidos = Math.max(erp?.pedidosUnicos ?? 0, shop?.pedidosUnicos ?? 0, 1);

  return (
    <div className="space-y-6">
      {/* Side-by-Side Source Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {[
          { data: erp, title: 'ERP · Canal Tradicional / B2B', accent: '#2C4A3E' },
          { data: shop, title: 'SHOP · Comercio Electrónico', accent: '#B54D32' },
        ].map(({ data, title, accent }) => (
          <div
            key={title}
            className="bg-white border border-[#E2DFD5] rounded-lg p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#ECE9E1] pb-3">
              <div>
                <h3 className="text-base font-semibold text-[#1A211D]">{title}</h3>
                <p className="text-xs text-[#6B736E]">
                  {data && data.canalesDistintos.length > 0
                    ? `Canales observados: ${data.canalesDistintos.join(', ')}`
                    : 'Sin canales informados en la selección actual'}
                </p>
              </div>
              <span
                className="text-xs font-mono-tabular font-semibold"
                style={{ color: accent }}
              >
                {formatPercent(data?.shareFacturacion ?? 0)} del total
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <div className="text-[11px] text-[#6B736E]">Facturación neta</div>
                <div className="text-base font-semibold font-mono-tabular text-[#1A211D]">
                  {formatCurrency(data?.facturacionNeta ?? 0)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#6B736E]">Margen bruto</div>
                <div className="text-base font-semibold font-mono-tabular" style={{ color: accent }}>
                  {formatCurrency(data?.margenBruto ?? 0)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#6B736E]">Margen %</div>
                <div className="text-base font-semibold font-mono-tabular text-[#1A211D]">
                  {formatPercent(data?.margenPorcentual ?? null)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#6B736E]">Ticket medio</div>
                <div className="text-base font-semibold font-mono-tabular text-[#1A211D]">
                  {formatCurrency(data?.ticketMedio ?? null)}
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-[#ECE9E1] flex flex-wrap gap-x-5 gap-y-1 text-xs text-[#545D57] font-mono-tabular">
              <span>Pedidos: {formatInteger(data?.pedidosUnicos ?? 0)}</span>
              <span>Clientes: {formatInteger(data?.clientesUnicos ?? 0)}</span>
              <span>Unidades: {formatInteger(data?.unidades ?? 0)}</span>
              <span>Email: {formatPercent(data?.porcentajeConEmail ?? 0)}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Comparative Visual Bars + Time Evolution Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-5 bg-white border border-[#E2DFD5] rounded-lg p-5 space-y-5">
          <div>
            <h3 className="text-sm font-semibold text-[#1A211D]">
              Comparativa visual directa
            </h3>
            <p className="text-xs text-[#6B736E]">
              Relación de volumen, ingresos y rentabilidad entre ERP y SHOP
            </p>
          </div>

          {[
            {
              title: 'Facturación neta',
              erpRaw: erp?.facturacionNeta ?? 0,
              shopRaw: shop?.facturacionNeta ?? 0,
              erpStr: formatCurrency(erp?.facturacionNeta ?? 0),
              shopStr: formatCurrency(shop?.facturacionNeta ?? 0),
              max: maxFact,
            },
            {
              title: 'Margen bruto',
              erpRaw: erp?.margenBruto ?? 0,
              shopRaw: shop?.margenBruto ?? 0,
              erpStr: formatCurrency(erp?.margenBruto ?? 0),
              shopStr: formatCurrency(shop?.margenBruto ?? 0),
              max: maxMargen,
            },
            {
              title: 'Pedidos únicos',
              erpRaw: erp?.pedidosUnicos ?? 0,
              shopRaw: shop?.pedidosUnicos ?? 0,
              erpStr: formatInteger(erp?.pedidosUnicos ?? 0),
              shopStr: formatInteger(shop?.pedidosUnicos ?? 0),
              max: maxPedidos,
            },
          ].map((item) => (
            <div key={item.title} className="space-y-2">
              <div className="text-xs font-medium text-[#1A211D]">{item.title}</div>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-xs">
                  <span className="w-11 font-mono-tabular text-[#545D57]">ERP</span>
                  <div className="flex-1 h-2.5 bg-[#EFEDE6] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#2C4A3E] rounded-full"
                      style={{
                        width: `${Math.max(0, Math.min(100, (item.erpRaw / item.max) * 100))}%`,
                      }}
                    />
                  </div>
                  <span className="w-28 text-right font-mono-tabular font-medium">
                    {item.erpStr}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="w-11 font-mono-tabular text-[#545D57]">SHOP</span>
                  <div className="flex-1 h-2.5 bg-[#EFEDE6] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#B54D32] rounded-full"
                      style={{
                        width: `${Math.max(0, Math.min(100, (item.shopRaw / item.max) * 100))}%`,
                      }}
                    />
                  </div>
                  <span className="w-28 text-right font-mono-tabular font-medium">
                    {item.shopStr}
                  </span>
                </div>
              </div>
            </div>
          ))}

          <div className="pt-3 border-t border-[#ECE9E1] text-xs text-[#545D57] leading-relaxed">
            <span className="font-semibold text-[#1A211D]">Nota metodológica: </span>
            Al no existir una clave común de cliente entre ERP y SHOP, los clientes y pedidos
            se contabilizan por separado dentro de cada sistema mediante{' '}
            <span className="font-mono-tabular">(origen_sistema, id_cliente_origen)</span> y{' '}
            <span className="font-mono-tabular">(origen_sistema, id_pedido_origen)</span>.
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-[#E2DFD5] rounded-lg p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-[#1A211D]">
                Evolución temporal comparada (ERP vs. SHOP)
              </h3>
              <p className="text-xs text-[#6B736E]">
                Facturación neta por sistema en cada periodo
              </p>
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
              mode="sources"
              forecast={forecast}
            />
            <ForecastMethodologyNote forecast={forecast} mode="sources" />
          </div>
        </div>
      </div>

      {/* Detailed Side-by-Side Matrix */}
      <div className="bg-white border border-[#E2DFD5] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#ECE9E1]">
          <h3 className="text-sm font-semibold text-[#1A211D]">
            Matriz comparativa completa (ERP vs. SHOP)
          </h3>
          <p className="text-[11px] text-[#6B736E]">
            Métricas financieras, volumétricas y diferencias estructurales de cobertura
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#FAF9F5] text-[#545D57] border-b border-[#ECE9E1]">
              <tr>
                <th className="text-left font-medium px-5 py-2.5">Indicador</th>
                <th className="text-right font-medium px-5 py-2.5 text-[#2C4A3E]">ERP</th>
                <th className="text-right font-medium px-5 py-2.5 text-[#B54D32]">SHOP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE9E1]">
              {metricRows.map((row) => (
                <tr key={row.label} className="hover:bg-[#FAF9F5]">
                  <td
                    className={`px-5 py-2.5 ${
                      row.highlight ? 'font-semibold text-[#1A211D]' : 'text-[#545D57]'
                    }`}
                  >
                    {row.label}
                  </td>
                  <td
                    className={`px-5 py-2.5 text-right font-mono-tabular ${
                      row.highlight ? 'font-semibold text-[#1A211D]' : ''
                    }`}
                  >
                    {row.erpVal}
                  </td>
                  <td
                    className={`px-5 py-2.5 text-right font-mono-tabular ${
                      row.highlight ? 'font-semibold text-[#1A211D]' : ''
                    }`}
                  >
                    {row.shopVal}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
