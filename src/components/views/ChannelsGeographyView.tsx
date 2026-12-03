import React, { useMemo, useState } from 'react';
import { VentaIntegradaRow } from '../../types/bigquery';
import {
  computeDimensionBreakdown,
  DimensionRow,
} from '../../utils/analytics';
import {
  formatCurrency,
  formatInteger,
  formatPercent,
} from '../../utils/format';
import { HorizontalBarList } from '../Charts';

interface ChannelsGeographyViewProps {
  rows: VentaIntegradaRow[];
}

type DimTab = 'canal_comercial' | 'pais' | 'region_provincia' | 'pais_region';

export const ChannelsGeographyView: React.FC<ChannelsGeographyViewProps> = ({
  rows,
}) => {
  const [activeTab, setActiveTab] = useState<DimTab>('canal_comercial');

  const channels = useMemo(
    () => computeDimensionBreakdown(rows, 'canal_comercial'),
    [rows]
  );
  const countries = useMemo(
    () => computeDimensionBreakdown(rows, 'pais'),
    [rows]
  );
  const regions = useMemo(
    () => computeDimensionBreakdown(rows, 'region_provincia'),
    [rows]
  );
  const countryRegions = useMemo(
    () => computeDimensionBreakdown(rows, 'pais_region'),
    [rows]
  );

  const activeRows: DimensionRow[] =
    activeTab === 'canal_comercial'
      ? channels
      : activeTab === 'pais'
        ? countries
        : activeTab === 'region_provincia'
          ? regions
          : countryRegions;

  const missingRegionsCount = regions
    .filter((r) => r.isMissing)
    .reduce((acc, r) => acc + r.registros, 0);
  const missingCountriesCount = countries
    .filter((r) => r.isMissing)
    .reduce((acc, r) => acc + r.registros, 0);

  return (
    <div className="space-y-6">
      {/* Side-by-Side Overview Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="bg-white border border-[#E2DFD5] rounded-lg p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-[#1A211D]">
              Por canal comercial
            </h3>
            <p className="text-xs text-[#6B736E]">
              Distribución de facturación neta en canal_comercial
            </p>
          </div>
          <HorizontalBarList
            items={channels.slice(0, 8).map((c) => ({
              label: c.label,
              value: c.facturacionNeta,
              formattedValue: formatCurrency(c.facturacionNeta),
              extraText: formatPercent(c.shareFacturacion),
              accent: c.isMissing ? 'ochre' : 'olive',
            }))}
          />
        </div>

        <div className="bg-white border border-[#E2DFD5] rounded-lg p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-[#1A211D]">
              Por país
            </h3>
            <p className="text-xs text-[#6B736E]">
              {missingCountriesCount > 0
                ? `${formatInteger(missingCountriesCount)} reg. sin país informado`
                : 'Cobertura completa del campo pais'}
            </p>
          </div>
          <HorizontalBarList
            items={countries.slice(0, 8).map((c) => ({
              label: c.label,
              value: c.facturacionNeta,
              formattedValue: formatCurrency(c.facturacionNeta),
              extraText: formatPercent(c.shareFacturacion),
              accent: c.isMissing ? 'ochre' : 'terracotta',
            }))}
          />
        </div>

        <div className="bg-white border border-[#E2DFD5] rounded-lg p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-[#1A211D]">
              Por región / provincia
            </h3>
            <p className="text-xs text-[#6B736E]">
              {missingRegionsCount > 0
                ? `${formatInteger(missingRegionsCount)} reg. con region_provincia NULL`
                : 'Cobertura completa del campo region_provincia'}
            </p>
          </div>
          <HorizontalBarList
            items={regions.slice(0, 8).map((r) => ({
              label: r.label,
              value: r.facturacionNeta,
              formattedValue: formatCurrency(r.facturacionNeta),
              extraText: formatPercent(r.shareFacturacion),
              accent: r.isMissing ? 'ochre' : 'olive',
            }))}
          />
        </div>
      </div>

      {/* Detailed Interactive Breakdown Table */}
      <div className="bg-white border border-[#E2DFD5] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#ECE9E1] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#1A211D]">
              Desglose analítico por dimensión comercial y geográfica
            </h3>
            <p className="text-[11px] text-[#6B736E]">
              Los valores nulos o ausentes en BigQuery se muestran explícitamente como «Sin especificar (NULL)» sin interpolación
            </p>
          </div>

          <div className="inline-flex rounded-md border border-[#D5D1C7] bg-[#FAF9F5] p-0.5">
            {[
              { id: 'canal_comercial' as const, label: 'Canal comercial' },
              { id: 'pais' as const, label: 'País' },
              { id: 'region_provincia' as const, label: 'Región / Provincia' },
              { id: 'pais_region' as const, label: 'País + Provincia' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-[#2C4A3E] text-white'
                    : 'text-[#545D57] hover:text-[#1A211D]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#FAF9F5] text-[#545D57] border-b border-[#ECE9E1]">
              <tr>
                {activeTab === 'pais_region' && (
                  <th className="text-left font-medium px-4 py-2.5">País</th>
                )}
                <th className="text-left font-medium px-4 py-2.5">
                  {activeTab === 'canal_comercial'
                    ? 'Canal comercial'
                    : activeTab === 'pais'
                      ? 'País'
                      : 'Región / Provincia'}
                </th>
                <th className="text-right font-medium px-3 py-2.5">Pedidos</th>
                <th className="text-right font-medium px-3 py-2.5">Clientes</th>
                <th className="text-right font-medium px-3 py-2.5">Unidades</th>
                <th className="text-right font-medium px-3 py-2.5">Facturación neta</th>
                <th className="text-right font-medium px-3 py-2.5">Cuota %</th>
                <th className="text-right font-medium px-3 py-2.5">Margen bruto</th>
                <th className="text-right font-medium px-4 py-2.5">Margen %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE9E1]">
              {activeRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={activeTab === 'pais_region' ? 9 : 8}
                    className="px-4 py-8 text-center text-[#6B736E]"
                  >
                    Sin registros para los filtros seleccionados.
                  </td>
                </tr>
              ) : (
                activeRows.map((row, idx) => (
                  <tr
                    key={`${row.secondaryLabel ?? ''}-${row.label}-${idx}`}
                    className="hover:bg-[#FAF9F5]"
                  >
                    {activeTab === 'pais_region' && (
                      <td
                        className={`px-4 py-2.5 ${
                          row.secondaryLabel === 'Sin especificar (NULL)'
                            ? 'italic text-[#8F6521]'
                            : 'text-[#545D57]'
                        }`}
                      >
                        {row.secondaryLabel}
                      </td>
                    )}
                    <td
                      className={`px-4 py-2.5 font-medium ${
                        row.isMissing ? 'italic text-[#8F6521]' : 'text-[#1A211D]'
                      }`}
                    >
                      {row.label}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular">
                      {formatInteger(row.pedidosUnicos)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular">
                      {formatInteger(row.clientesUnicos)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular">
                      {formatInteger(row.unidades)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular font-semibold">
                      {formatCurrency(row.facturacionNeta)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular text-[#545D57]">
                      {formatPercent(row.shareFacturacion)}
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right font-mono-tabular font-semibold ${
                        row.margenBruto >= 0 ? 'text-[#2C4A3E]' : 'text-[#B54D32]'
                      }`}
                    >
                      {formatCurrency(row.margenBruto)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono-tabular">
                      {formatPercent(row.margenPorcentual)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
