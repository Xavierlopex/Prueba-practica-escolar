import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Download,
  Info,
  Layers,
  Package,
  ShoppingBag,
} from 'lucide-react';
import {
  AggregatedMetrics,
  FilterState,
  NavSection,
} from '../types/bigquery';
import {
  AnalisisNuevoData,
  NuevoSourceBreakdownRow,
  SomosFrutaCatalogProduct,
} from '../types/analisisNuevo';
import {
  applyFilters,
  computeAggregatedMetrics,
  computeSourceComparison,
} from '../utils/analytics';
import {
  formatCurrency,
  formatInteger,
  formatPercent,
  formatTimestamp,
} from '../utils/format';
import { KpiCard } from './KpiCard';

interface NuevoDatasetBlockProps {
  data: AnalisisNuevoData | null;
  isLoading: boolean;
  filters: FilterState;
  activeSection: NavSection;
  existingMetrics: AggregatedMetrics;
  includeNuevoInExport: boolean;
  onToggleIncludeNuevoInExport: (include: boolean) => void;
  onExportCatalogCsv: (products: SomosFrutaCatalogProduct[]) => void;
  onExportIntegradaNuevoCsv: () => void;
  onExportNuevoXlsx: (products: SomosFrutaCatalogProduct[]) => void;
}

type NuevoTab = 'catalogo' | 'fact_ventas' | 'integrada_nuevo';
type CatalogQuickFilter =
  | 'all'
  | 'with_offer'
  | 'with_sub5'
  | 'available'
  | 'with_quality_obs';

function formatCatalogPrice(val: number | null): string {
  if (val === null) return '—';
  return formatCurrency(val);
}

export const NuevoDatasetBlock: React.FC<NuevoDatasetBlockProps> = ({
  data,
  isLoading,
  filters,
  activeSection,
  existingMetrics,
  includeNuevoInExport,
  onToggleIncludeNuevoInExport,
  onExportCatalogCsv,
  onExportIntegradaNuevoCsv,
  onExportNuevoXlsx,
}) => {
  const [activeTab, setActiveTab] = useState<NuevoTab>('catalogo');
  const [catalogFilter, setCatalogFilter] = useState<CatalogQuickFilter>('all');
  const [showRawColumns, setShowRawColumns] = useState(false);

  const filteredCatalog = useMemo(() => {
    const products = data?.catalogProducts ?? [];
    const search = filters.search.trim().toLowerCase();

    return products.filter((p) => {
      if (catalogFilter === 'with_offer') {
        if (!p.tieneOferta && p.precioOferta === null) return false;
      } else if (catalogFilter === 'with_sub5') {
        if (!p.tieneSuscripcion5 && p.precioSuscripcion5 === null) return false;
      } else if (catalogFilter === 'available') {
        if (p.disponible !== true) return false;
      } else if (catalogFilter === 'with_quality_obs') {
        if (!p.observacionesCalidad) return false;
      }

      if (!search) return true;
      const haystack = [
        p.codigo,
        p.nombre,
        p.categoria,
        p.formato,
        p.disponibilidad,
        p.observacionesCalidad,
        ...Object.values(p.rawRecord).map((v) => (v === null ? '' : String(v))),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(search);
    });
  }, [data?.catalogProducts, catalogFilter, filters.search]);

  const catalogCounts = useMemo(() => {
    const products = data?.catalogProducts ?? [];
    return {
      total: products.length,
      offers: products.filter((p) => p.tieneOferta || p.precioOferta !== null).length,
      sub5: products.filter((p) => p.tieneSuscripcion5 || p.precioSuscripcion5 !== null).length,
      available: products.filter((p) => p.disponible === true).length,
      qualityObs: products.filter((p) => Boolean(p.observacionesCalidad)).length,
    };
  }, [data?.catalogProducts]);

  const filteredFactVentasRows = useMemo(() => {
    if (!data || data.factVentasRows.length === 0) return [];
    return applyFilters(data.factVentasRows, filters);
  }, [data, filters]);

  const factVentasMetrics = useMemo(
    () => computeAggregatedMetrics(filteredFactVentasRows),
    [filteredFactVentasRows]
  );

  const filteredIntegradaConNuevoRows = useMemo(() => {
    if (!data || !data.integradaConNuevoUsesStandardSchema) return [];
    return applyFilters(data.integradaConNuevoRows, filters);
  }, [data, filters]);

  const integradaConNuevoMetrics = useMemo(
    () => computeAggregatedMetrics(filteredIntegradaConNuevoRows),
    [filteredIntegradaConNuevoRows]
  );

  const integradaConNuevoSources: NuevoSourceBreakdownRow[] = useMemo(() => {
    if (!data) return [];
    if (data.integradaConNuevoUsesStandardSchema) {
      return computeSourceComparison(filteredIntegradaConNuevoRows)
        .filter((s) => s.registros > 0)
        .map((s) => ({
          origenSistema: s.origenSistema,
          registros: s.registros,
          pedidosUnicos: s.pedidosUnicos,
          unidades: s.unidades,
          facturacionNeta: s.facturacionNeta,
          costeTotal: s.costeTotal,
          margenBruto: s.margenBruto,
          margenPorcentual: s.margenPorcentual,
        }));
    }
    return data.integradaConNuevoRawBreakdown;
  }, [data, filteredIntegradaConNuevoRows]);

  const resourceErrors = useMemo(() => {
    if (!data) return [];
    return [
      data.catalogStatus,
      data.factVentasStatus,
      data.integradaConNuevoStatus,
    ].filter((s) => s.error !== null);
  }, [data]);

  const sectionContextHint = useMemo(() => {
    switch (activeSection) {
      case 'productos':
        return 'Contexto Productos: consulta abajo las 18 referencias reales del catálogo SomosFruta (precios, ofertas, suscripción 5% y observaciones de calidad).';
      case 'fuentes':
        return 'Contexto Fuentes: compara las fuentes ERP y SHOP con la vista integrada ventas_integradas_con_nuevo del dataset analisis_nuevo.';
      case 'calidad':
        return 'Contexto Calidad: revisa abajo las observaciones de calidad del catálogo SomosFruta y la cobertura real de fact_ventas_somosfruta_nuevo.';
      case 'temporal':
        return 'Contexto Temporal: verifica si existen ventas fechadas en fact_ventas_somosfruta_nuevo o en ventas_integradas_con_nuevo bajo los filtros activos.';
      default:
        return 'Recursos reales en EU del dataset analisis_nuevo integrados junto al análisis principal.';
    }
  }, [activeSection]);

  const integrCountDisplay = data?.integradaConNuevoUsesStandardSchema
    ? filteredIntegradaConNuevoRows.length
    : (data?.integradaConNuevoRawSummary?.registros ??
      data?.integradaConNuevoStatus.totalRows ??
      0);

  return (
    <section
      aria-label="Nuevos Datos (analisis_nuevo - SomosFruta)"
      className="bg-white border border-[#D5D1C7] rounded-lg overflow-hidden shadow-xs"
    >
      {/* Header Strip */}
      <div className="bg-[#FAF9F5] border-b border-[#E2DFD5] px-5 py-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Database className="w-4 h-4 text-[#2C4A3E] shrink-0" />
              <h2 className="font-display text-base md:text-lg font-semibold text-[#1A211D]">
                Nuevos Datos (analisis_nuevo - SomosFruta)
              </h2>
              <span className="font-mono-tabular text-[11px] px-2 py-0.5 rounded bg-[#EFECE3] text-[#2C4A3E] border border-[#D5D1C7]">
                {data?.projectId ?? 'gen-lang-client-0392910219'}.analisis_nuevo ({data?.location ?? 'EU'})
              </span>
            </div>
            <p className="text-xs text-[#545D57]">{sectionContextHint}</p>
          </div>

          {/* Export Inclusion Toggle + Direct Export Actions */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-md border border-[#D5D1C7] bg-white text-xs text-[#1A211D] cursor-pointer">
              <input
                type="checkbox"
                checked={includeNuevoInExport}
                onChange={(e) => onToggleIncludeNuevoInExport(e.target.checked)}
                className="accent-[#2C4A3E] rounded cursor-pointer"
              />
              <span>Incluir en Excel (.xlsx) global</span>
            </label>

            <button
              type="button"
              onClick={() => onExportCatalogCsv(filteredCatalog)}
              disabled={!data || filteredCatalog.length === 0}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#D5D1C7] bg-white text-xs font-medium text-[#1A211D] hover:bg-[#F6F5F0] disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
              title="Exportar catálogo filtrado de dim_catalogo_somosfruta_nuevo a CSV"
            >
              <Download className="w-3.5 h-3.5 text-[#545D57]" />
              CSV catálogo
            </button>

            <button
              type="button"
              onClick={onExportIntegradaNuevoCsv}
              disabled={!data || !data.integradaConNuevoStatus.exists}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#D5D1C7] bg-white text-xs font-medium text-[#1A211D] hover:bg-[#F6F5F0] disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
              title="Exportar ventas_integradas_con_nuevo a CSV"
            >
              <Download className="w-3.5 h-3.5 text-[#545D57]" />
              CSV integrada nuevo
            </button>

            <button
              type="button"
              onClick={() => onExportNuevoXlsx(filteredCatalog)}
              disabled={!data}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#2C4A3E] text-white text-xs font-semibold hover:bg-[#233B31] disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
              title="Exportar por separado el bloque completo analisis_nuevo a Excel (.xlsx)"
            >
              <Download className="w-3.5 h-3.5" />
              Excel analisis_nuevo
            </button>
          </div>
        </div>

        {/* Loading or Error Diagnostics */}
        {isLoading && !data && (
          <div className="bg-white border border-[#E2DFD5] rounded-md px-4 py-3 text-xs text-[#545D57]">
            Consultando <span className="font-mono-tabular">dim_catalogo_somosfruta_nuevo</span>,{' '}
            <span className="font-mono-tabular">fact_ventas_somosfruta_nuevo</span> y{' '}
            <span className="font-mono-tabular">ventas_integradas_con_nuevo</span> en BigQuery (EU)...
          </div>
        )}

        {resourceErrors.length > 0 && (
          <div
            role="alert"
            className="bg-[#FDF7F5] border border-[#B54D32]/35 rounded-md p-3 space-y-2 text-xs"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-[#B54D32] shrink-0 mt-0.5" />
              <div className="space-y-1 min-w-0">
                <div className="font-semibold text-[#8C331D]">
                  Diagnóstico de lectura directa en BigQuery (analisis_nuevo)
                </div>
                {resourceErrors.map((resErr) => (
                  <div key={resErr.tableId} className="text-[#545D57]">
                    <span className="font-mono-tabular font-semibold text-[#1A211D]">
                      {resErr.tableId}:
                    </span>{' '}
                    {resErr.error?.diagnosis} ({resErr.error?.status}: {resErr.error?.message})
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 3 Real Resources Overview Cards */}
        {data && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <div className="bg-white border border-[#E2DFD5] rounded-md p-3.5 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono-tabular text-[#545D57]">
                  dim_catalogo_somosfruta_nuevo
                </span>
                {data.catalogStatus.exists ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2C4A3E]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Activa ({data.catalogStatus.location ?? 'EU'})
                  </span>
                ) : (
                  <span className="text-[11px] font-medium text-[#B54D32]">
                    No disponible
                  </span>
                )}
              </div>
              <div className="text-lg font-semibold font-mono-tabular text-[#1A211D]">
                {formatInteger(data.catalogProducts.length)} productos reales
              </div>
              <div className="text-[11px] text-[#6B736E]">
                {formatInteger(catalogCounts.offers)} con oferta ·{' '}
                {formatInteger(catalogCounts.sub5)} suscripción 5% ·{' '}
                {formatInteger(catalogCounts.available)} disponibles
              </div>
            </div>

            <div className="bg-white border border-[#E2DFD5] rounded-md p-3.5 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono-tabular text-[#545D57]">
                  fact_ventas_somosfruta_nuevo
                </span>
                {data.factVentasStatus.exists ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2C4A3E]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Activa ({data.factVentasStatus.location ?? 'EU'})
                  </span>
                ) : (
                  <span className="text-[11px] font-medium text-[#B54D32]">
                    No disponible
                  </span>
                )}
              </div>
              <div className="text-lg font-semibold font-mono-tabular text-[#1A211D]">
                {data.factVentasStatus.totalRows === 0
                  ? '0 registros de venta'
                  : `${formatInteger(data.factVentasStatus.totalRows)} registros`}
              </div>
              <div className="text-[11px] text-[#6B736E]">
                {data.factVentasStatus.totalRows === 0
                  ? '0 registros de venta cargados (sin datos inventados)'
                  : `${formatInteger(filteredFactVentasRows.length)} cumplen filtros activos`}
              </div>
            </div>

            <div className="bg-white border border-[#E2DFD5] rounded-md p-3.5 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono-tabular text-[#545D57]">
                  ventas_integradas_con_nuevo
                </span>
                {data.integradaConNuevoStatus.exists ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2C4A3E]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Vista ({data.integradaConNuevoStatus.location ?? 'EU'})
                  </span>
                ) : (
                  <span className="text-[11px] font-medium text-[#B54D32]">
                    No disponible
                  </span>
                )}
              </div>
              <div className="text-lg font-semibold font-mono-tabular text-[#1A211D]">
                {formatInteger(data.integradaConNuevoStatus.totalRows)} registros totales
              </div>
              <div className="text-[11px] text-[#6B736E]">
                {data.integradaConNuevoUsesStandardSchema
                  ? `${formatInteger(integrCountDisplay)} bajo filtros activos (vs. ${formatInteger(existingMetrics.registros)} en ventas_integradas)`
                  : `Actualizado: ${formatTimestamp(data.fetchedAt)}`}
              </div>
            </div>
          </div>
        )}

        {/* Internal Section Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="inline-flex flex-wrap rounded-md border border-[#D5D1C7] bg-white p-0.5">
            <button
              type="button"
              onClick={() => setActiveTab('catalogo')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'catalogo'
                  ? 'bg-[#2C4A3E] text-white'
                  : 'text-[#545D57] hover:text-[#1A211D]'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              Catálogo SomosFruta ({formatInteger(filteredCatalog.length)}/
              {formatInteger(catalogCounts.total)})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('fact_ventas')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'fact_ventas'
                  ? 'bg-[#2C4A3E] text-white'
                  : 'text-[#545D57] hover:text-[#1A211D]'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              Fact Ventas SomosFruta ({formatInteger(data?.factVentasStatus.totalRows ?? 0)})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('integrada_nuevo')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'integrada_nuevo'
                  ? 'bg-[#2C4A3E] text-white'
                  : 'text-[#545D57] hover:text-[#1A211D]'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Vista ventas_integradas_con_nuevo
            </button>
          </div>

          {activeTab === 'catalogo' && (
            <label className="inline-flex items-center gap-1.5 text-xs text-[#545D57] cursor-pointer">
              <input
                type="checkbox"
                checked={showRawColumns}
                onChange={(e) => setShowRawColumns(e.target.checked)}
                className="accent-[#2C4A3E] cursor-pointer"
              />
              <span>Ver todas las columnas originales de BigQuery</span>
            </label>
          )}
        </div>
      </div>

      {/* Tab Body */}
      <div className="p-5">
        {!data ? (
          <div className="text-xs text-[#6B736E] py-4 text-center">
            {isLoading
              ? 'Cargando datos de analisis_nuevo...'
              : 'Pulsa "Actualizar datos" para consultar analisis_nuevo en BigQuery (EU).'}
          </div>
        ) : activeTab === 'catalogo' ? (
          <div className="space-y-4">
            {/* Catalog Filter Chips */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'all', label: 'Todos', count: catalogCounts.total },
                    { id: 'with_offer', label: 'Con oferta', count: catalogCounts.offers },
                    { id: 'with_sub5', label: 'Suscripción 5%', count: catalogCounts.sub5 },
                    { id: 'available', label: 'Disponibles', count: catalogCounts.available },
                    {
                      id: 'with_quality_obs',
                      label: 'Con obs. calidad',
                      count: catalogCounts.qualityObs,
                    },
                  ] as Array<{ id: CatalogQuickFilter; label: string; count: number }>
                ).map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setCatalogFilter(chip.id)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      catalogFilter === chip.id
                        ? 'bg-[#2C4A3E] text-white border-[#2C4A3E]'
                        : 'bg-[#FAF9F5] text-[#545D57] border-[#D5D1C7] hover:text-[#1A211D]'
                    }`}
                  >
                    {chip.label} ({formatInteger(chip.count)})
                  </button>
                ))}
              </div>
              {filters.search.trim() && (
                <span className="text-[11px] text-[#545D57]">
                  Búsqueda global aplicada: <strong className="text-[#1A211D]">"{filters.search}"</strong>
                </span>
              )}
            </div>

            {/* Catalog Table */}
            <div className="overflow-x-auto border border-[#ECE9E1] rounded-md">
              {showRawColumns && data.catalogColumns.length > 0 ? (
                <table className="w-full text-xs">
                  <thead className="bg-[#FAF9F5] text-[#545D57] border-b border-[#ECE9E1]">
                    <tr>
                      {data.catalogColumns.map((col) => (
                        <th key={col} className="text-left font-medium px-3 py-2.5 whitespace-nowrap">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECE9E1]">
                    {filteredCatalog.length === 0 ? (
                      <tr>
                        <td
                          colSpan={data.catalogColumns.length}
                          className="px-4 py-8 text-center text-[#6B736E]"
                        >
                          No existen productos en dim_catalogo_somosfruta_nuevo que coincidan con el filtro.
                        </td>
                      </tr>
                    ) : (
                      filteredCatalog.map((item) => (
                        <tr key={item.rowIndex} className="hover:bg-[#FAF9F5]">
                          {data.catalogColumns.map((col) => {
                            const val = item.rawRecord[col];
                            return (
                              <td
                                key={col}
                                className="px-3 py-2 font-mono-tabular text-[11px] text-[#1A211D] max-w-[260px] truncate"
                                title={val === null ? 'NULL' : String(val)}
                              >
                                {val === null ? (
                                  <span className="text-[#9EA6A1]">NULL</span>
                                ) : typeof val === 'boolean' ? (
                                  val ? 'TRUE' : 'FALSE'
                                ) : (
                                  String(val)
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              ) : (
                <table className="w-full text-xs">
                  <thead className="bg-[#FAF9F5] text-[#545D57] border-b border-[#ECE9E1]">
                    <tr>
                      <th className="text-left font-medium px-3 py-2.5 whitespace-nowrap">
                        Código / SKU
                      </th>
                      <th className="text-left font-medium px-3 py-2.5">
                        Producto SomosFruta
                      </th>
                      <th className="text-right font-medium px-3 py-2.5 whitespace-nowrap">
                        Precio base
                      </th>
                      <th className="text-right font-medium px-3 py-2.5 whitespace-nowrap">
                        Oferta / Precio oferta
                      </th>
                      <th className="text-right font-medium px-3 py-2.5 whitespace-nowrap">
                        Suscripción 5%
                      </th>
                      <th className="text-left font-medium px-3 py-2.5 whitespace-nowrap">
                        Disponibilidad
                      </th>
                      <th className="text-left font-medium px-3 py-2.5">
                        Observaciones de calidad
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECE9E1]">
                    {filteredCatalog.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-[#6B736E]">
                          {data.catalogStatus.exists
                            ? 'Ninguno de los productos del catálogo coincide con los filtros actuales.'
                            : 'La tabla dim_catalogo_somosfruta_nuevo no está disponible.'}
                        </td>
                      </tr>
                    ) : (
                      filteredCatalog.map((item) => (
                        <tr key={item.rowIndex} className="hover:bg-[#FAF9F5]">
                          <td className="px-3 py-2.5 font-mono-tabular text-[#545D57] whitespace-nowrap">
                            {item.codigo ?? `#${item.rowIndex + 1}`}
                          </td>
                          <td className="px-3 py-2.5 max-w-[260px]">
                            <div className="font-medium text-[#1A211D] truncate" title={item.nombre}>
                              {item.nombre}
                            </div>
                            {(item.categoria || item.formato) && (
                              <div className="text-[11px] text-[#6B736E] truncate">
                                {[item.categoria, item.formato].filter(Boolean).join(' · ')}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono-tabular font-semibold whitespace-nowrap">
                            {formatCatalogPrice(item.precioBase)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono-tabular whitespace-nowrap">
                            {item.precioOferta !== null ? (
                              <span className="text-[#B54D32] font-semibold">
                                {formatCurrency(item.precioOferta)}
                              </span>
                            ) : item.ofertaTexto ? (
                              <span className="text-[#B54D32]">{item.ofertaTexto}</span>
                            ) : item.tieneOferta === true ? (
                              <span className="text-[#B54D32] font-medium">Con oferta</span>
                            ) : (
                              <span className="text-[#6B736E]">Sin oferta</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono-tabular whitespace-nowrap">
                            {item.precioSuscripcion5 !== null ? (
                              <span className="text-[#2C4A3E] font-semibold">
                                {formatCurrency(item.precioSuscripcion5)}
                              </span>
                            ) : item.suscripcionTexto ? (
                              <span className="text-[#2C4A3E]">{item.suscripcionTexto}</span>
                            ) : item.tieneSuscripcion5 === true ? (
                              <span className="text-[#2C4A3E] font-medium">Sí (−5%)</span>
                            ) : item.tieneSuscripcion5 === false ? (
                              <span className="text-[#6B736E]">No</span>
                            ) : (
                              <span className="text-[#6B736E]">—</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            {item.disponible === true ? (
                              <span className="inline-flex items-center gap-1 text-[#2C4A3E] font-medium">
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                {item.disponibilidad ?? 'Disponible'}
                              </span>
                            ) : item.disponible === false ? (
                              <span className="inline-flex items-center gap-1 text-[#B54D32] font-medium">
                                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                {item.disponibilidad ?? 'No disponible'}
                              </span>
                            ) : (
                              <span className="text-[#545D57]">
                                {item.disponibilidad ?? 'Sin especificar'}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-[#545D57] max-w-[280px]">
                            {item.observacionesCalidad ? (
                              <span className="text-[#8F6521]">{item.observacionesCalidad}</span>
                            ) : (
                              <span className="text-[#9EA6A1]">Sin observaciones</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        ) : activeTab === 'fact_ventas' ? (
          data.factVentasStatus.totalRows === 0 ? (
            <div className="bg-[#FAF9F5] border border-dashed border-[#D5D1C7] rounded-lg p-6 flex items-start gap-3">
              <Info className="w-4 h-4 text-[#2C4A3E] shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs">
                <div className="font-semibold text-[#1A211D]">
                  0 registros de venta cargados (sin datos inventados)
                </div>
                <p className="text-[#545D57] leading-relaxed">
                  La tabla{' '}
                  <span className="font-mono-tabular">
                    {data.projectId}.analisis_nuevo.fact_ventas_somosfruta_nuevo
                  </span>{' '}
                  en ubicación {data.factVentasStatus.location ?? 'EU'} contiene actualmente{' '}
                  <span className="font-mono-tabular font-semibold text-[#1A211D]">0</span> filas.
                  No se generan cifras simuladas ni de relleno; en cuanto se carguen pedidos reales de SomosFruta, aparecerán aquí automáticamente al pulsar "Actualizar datos".
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {data.factVentasRows.length > 0 ? (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <KpiCard
                      label="Registros filtrados"
                      value={formatInteger(factVentasMetrics.registros)}
                      subtext={`De ${formatInteger(data.factVentasStatus.totalRows)} totales`}
                    />
                    <KpiCard
                      label="Facturación neta"
                      value={formatCurrency(factVentasMetrics.facturacionNeta)}
                      emphasis="olive"
                    />
                    <KpiCard
                      label="Margen bruto"
                      value={formatCurrency(factVentasMetrics.margenBruto)}
                      subtext={`Margen: ${formatPercent(factVentasMetrics.margenPorcentual)}`}
                    />
                    <KpiCard
                      label="Unidades / Pedidos"
                      value={`${formatInteger(factVentasMetrics.unidades)} / ${formatInteger(factVentasMetrics.pedidosUnicos)}`}
                    />
                  </div>
                </>
              ) : (
                <div className="overflow-x-auto border border-[#ECE9E1] rounded-md">
                  <table className="w-full text-xs">
                    <thead className="bg-[#FAF9F5] text-[#545D57] border-b border-[#ECE9E1]">
                      <tr>
                        {data.factVentasStatus.columns.map((c) => (
                          <th key={c} className="text-left font-medium px-3 py-2 whitespace-nowrap">
                            {c}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECE9E1]">
                      {data.factVentasRawRows.slice(0, 50).map((row, i) => (
                        <tr key={i} className="hover:bg-[#FAF9F5]">
                          {data.factVentasStatus.columns.map((c) => (
                            <td key={c} className="px-3 py-2 font-mono-tabular whitespace-nowrap">
                              {row[c] === null ? 'NULL' : String(row[c])}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )
        ) : (
          <div className="space-y-4">
            {/* Comparison cards: Anterior vs Integrada con Nuevo */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
              <KpiCard
                label="Registros (con nuevo)"
                value={formatInteger(
                  data.integradaConNuevoUsesStandardSchema
                    ? integradaConNuevoMetrics.registros
                    : (data.integradaConNuevoRawSummary?.registros ??
                        data.integradaConNuevoStatus.totalRows)
                )}
                subtext={`Anterior: ${formatInteger(existingMetrics.registros)} reg.`}
              />
              <KpiCard
                label="Facturación neta (con nuevo)"
                value={formatCurrency(
                  data.integradaConNuevoUsesStandardSchema
                    ? integradaConNuevoMetrics.facturacionNeta
                    : data.integradaConNuevoRawSummary?.facturacionNeta ?? null
                )}
                subtext={`Anterior: ${formatCurrency(existingMetrics.facturacionNeta)}`}
                emphasis="olive"
              />
              <KpiCard
                label="Margen bruto (con nuevo)"
                value={formatCurrency(
                  data.integradaConNuevoUsesStandardSchema
                    ? integradaConNuevoMetrics.margenBruto
                    : data.integradaConNuevoRawSummary?.margenBruto ?? null
                )}
                subtext={`Anterior: ${formatCurrency(existingMetrics.margenBruto)}`}
              />
              <KpiCard
                label="Unidades (con nuevo)"
                value={formatInteger(
                  data.integradaConNuevoUsesStandardSchema
                    ? integradaConNuevoMetrics.unidades
                    : data.integradaConNuevoRawSummary?.unidades ?? null
                )}
                subtext={`Anterior: ${formatInteger(existingMetrics.unidades)}`}
              />
            </div>

            {/* Source breakdown inside ventas_integradas_con_nuevo */}
            <div className="overflow-x-auto border border-[#ECE9E1] rounded-md">
              <table className="w-full text-xs">
                <thead className="bg-[#FAF9F5] text-[#545D57] border-b border-[#ECE9E1]">
                  <tr>
                    <th className="text-left font-medium px-4 py-2.5">origen_sistema</th>
                    <th className="text-right font-medium px-3 py-2.5">Registros</th>
                    <th className="text-right font-medium px-3 py-2.5">Unidades</th>
                    <th className="text-right font-medium px-3 py-2.5">Facturación neta</th>
                    <th className="text-right font-medium px-3 py-2.5">Coste total</th>
                    <th className="text-right font-medium px-3 py-2.5">Margen bruto</th>
                    <th className="text-right font-medium px-4 py-2.5">Margen %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECE9E1]">
                  {integradaConNuevoSources.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-6 text-center text-[#6B736E]">
                        Sin registros en ventas_integradas_con_nuevo bajo los filtros activos.
                      </td>
                    </tr>
                  ) : (
                    integradaConNuevoSources.map((src) => (
                      <tr key={src.origenSistema} className="hover:bg-[#FAF9F5]">
                        <td className="px-4 py-2.5 font-mono-tabular font-semibold text-[#1A211D]">
                          {src.origenSistema}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono-tabular">
                          {formatInteger(src.registros)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono-tabular">
                          {formatInteger(src.unidades)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono-tabular font-semibold">
                          {formatCurrency(src.facturacionNeta)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono-tabular text-[#545D57]">
                          {formatCurrency(src.costeTotal)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono-tabular font-semibold text-[#2C4A3E]">
                          {formatCurrency(src.margenBruto)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono-tabular">
                          {formatPercent(src.margenPorcentual)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
