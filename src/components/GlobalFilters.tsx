import React from 'react';
import { Download, RotateCcw, Search } from 'lucide-react';
import { FilterState, Granularity, SystemFilter, ValidityMode } from '../types/bigquery';
import { FilterOptions, NULL_LABEL, NULL_SENTINEL } from '../utils/analytics';

interface GlobalFiltersProps {
  filters: FilterState;
  onChange: (next: FilterState) => void;
  onReset: () => void;
  options: FilterOptions;
  onExportCsv: () => void;
  onExportXlsx: () => void;
  onExportRawXlsx: () => void;
  filteredCount: number;
  totalCount: number;
}

export const GlobalFilters: React.FC<GlobalFiltersProps> = ({
  filters,
  onChange,
  onReset,
  options,
  onExportCsv,
  onExportXlsx,
  onExportRawXlsx,
  filteredCount,
  totalCount,
}) => {
  const hasActiveFilters =
    filters.dateFrom !== '' ||
    filters.dateTo !== '' ||
    filters.system !== 'ALL' ||
    filters.channel !== 'ALL' ||
    filters.country !== 'ALL' ||
    filters.region !== 'ALL' ||
    filters.status !== 'ALL' ||
    filters.validityMode !== 'valid_only' ||
    filters.search.trim() !== '';

  return (
    <section
      aria-label="Filtros globales y exportación"
      className="bg-white border border-[#E2DFD5] rounded-lg p-4 space-y-3"
    >
      {/* Row 1: Search, Date Range, Granularity, System, Validity */}
      <div className="flex flex-wrap items-end gap-3">
        {/* Global Real-Time Search */}
        <div className="flex-1 min-w-[240px]">
          <label className="block text-[11px] font-medium text-[#545D57] mb-1">
            Búsqueda global (pedido, registro, cliente, email, producto)
          </label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#6B736E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={filters.search}
              onChange={(e) => onChange({ ...filters, search: e.target.value })}
              placeholder="Ej. PED-1042, ACE-01, Cooperativa, @gmail..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#FAF9F5] border border-[#D5D1C7] rounded-md focus:outline-none focus:border-[#2C4A3E] text-[#1A211D]"
            />
          </div>
        </div>

        {/* Date From / To */}
        <div className="flex items-end gap-2">
          <div>
            <label className="block text-[11px] font-medium text-[#545D57] mb-1">
              Desde fecha
            </label>
            <input
              type="date"
              value={filters.dateFrom}
              min={options.minDate || undefined}
              max={options.maxDate || undefined}
              onChange={(e) => onChange({ ...filters, dateFrom: e.target.value })}
              className="px-2.5 py-1.5 text-xs font-mono-tabular bg-[#FAF9F5] border border-[#D5D1C7] rounded-md focus:outline-none focus:border-[#2C4A3E]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[#545D57] mb-1">
              Hasta fecha
            </label>
            <input
              type="date"
              value={filters.dateTo}
              min={options.minDate || undefined}
              max={options.maxDate || undefined}
              onChange={(e) => onChange({ ...filters, dateTo: e.target.value })}
              className="px-2.5 py-1.5 text-xs font-mono-tabular bg-[#FAF9F5] border border-[#D5D1C7] rounded-md focus:outline-none focus:border-[#2C4A3E]"
            />
          </div>
        </div>

        {/* Granularity */}
        <div>
          <label className="block text-[11px] font-medium text-[#545D57] mb-1">
            Granularidad
          </label>
          <div className="inline-flex rounded-md border border-[#D5D1C7] bg-[#FAF9F5] p-0.5">
            {(
              [
                { id: 'day', label: 'Día' },
                { id: 'week', label: 'Semana' },
                { id: 'month', label: 'Mes' },
              ] as Array<{ id: Granularity; label: string }>
            ).map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => onChange({ ...filters, granularity: g.id })}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filters.granularity === g.id
                    ? 'bg-[#2C4A3E] text-white'
                    : 'text-[#545D57] hover:text-[#1A211D]'
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>
        </div>

        {/* System Origin */}
        <div>
          <label className="block text-[11px] font-medium text-[#545D57] mb-1">
            Origen sistema
          </label>
          <div className="inline-flex rounded-md border border-[#D5D1C7] bg-[#FAF9F5] p-0.5">
            {(
              [
                { id: 'ALL', label: 'Todos' },
                { id: 'ERP', label: 'ERP' },
                { id: 'SHOP', label: 'SHOP' },
              ] as Array<{ id: SystemFilter; label: string }>
            ).map((sys) => (
              <button
                key={sys.id}
                type="button"
                onClick={() => onChange({ ...filters, system: sys.id })}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filters.system === sys.id
                    ? sys.id === 'SHOP'
                      ? 'bg-[#B54D32] text-white'
                      : 'bg-[#2C4A3E] text-white'
                    : 'text-[#545D57] hover:text-[#1A211D]'
                }`}
              >
                {sys.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Row 2: Dimension Dropdowns, Validity Toggle & Export Actions */}
      <div className="flex flex-wrap items-end justify-between gap-3 pt-2 border-t border-[#ECE9E1]">
        <div className="flex flex-wrap items-end gap-2.5">
          {/* Canal comercial */}
          <div className="min-w-[140px]">
            <label className="block text-[11px] font-medium text-[#545D57] mb-1">
              Canal comercial
            </label>
            <select
              value={filters.channel}
              onChange={(e) => onChange({ ...filters, channel: e.target.value })}
              className="w-full px-2.5 py-1.5 text-xs bg-[#FAF9F5] border border-[#D5D1C7] rounded-md focus:outline-none focus:border-[#2C4A3E]"
            >
              <option value="ALL">Todos los canales</option>
              {options.channels.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
              {options.hasNullChannel && (
                <option value={NULL_SENTINEL}>{NULL_LABEL}</option>
              )}
            </select>
          </div>

          {/* Pais */}
          <div className="min-w-[120px]">
            <label className="block text-[11px] font-medium text-[#545D57] mb-1">
              País
            </label>
            <select
              value={filters.country}
              onChange={(e) => onChange({ ...filters, country: e.target.value })}
              className="w-full px-2.5 py-1.5 text-xs bg-[#FAF9F5] border border-[#D5D1C7] rounded-md focus:outline-none focus:border-[#2C4A3E]"
            >
              <option value="ALL">Todos</option>
              {options.countries.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
              {options.hasNullCountry && (
                <option value={NULL_SENTINEL}>{NULL_LABEL}</option>
              )}
            </select>
          </div>

          {/* Region / Provincia */}
          <div className="min-w-[150px]">
            <label className="block text-[11px] font-medium text-[#545D57] mb-1">
              Región / Provincia
            </label>
            <select
              value={filters.region}
              onChange={(e) => onChange({ ...filters, region: e.target.value })}
              className="w-full px-2.5 py-1.5 text-xs bg-[#FAF9F5] border border-[#D5D1C7] rounded-md focus:outline-none focus:border-[#2C4A3E]"
            >
              <option value="ALL">Todas</option>
              {options.regions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
              {options.hasNullRegion && (
                <option value={NULL_SENTINEL}>{NULL_LABEL}</option>
              )}
            </select>
          </div>

          {/* Estado */}
          <div className="min-w-[140px]">
            <label className="block text-[11px] font-medium text-[#545D57] mb-1">
              Estado normalizado
            </label>
            <select
              value={filters.status}
              onChange={(e) => onChange({ ...filters, status: e.target.value })}
              className="w-full px-2.5 py-1.5 text-xs bg-[#FAF9F5] border border-[#D5D1C7] rounded-md focus:outline-none focus:border-[#2C4A3E]"
            >
              <option value="ALL">Todos</option>
              {options.statuses.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
              {options.hasNullStatus && (
                <option value={NULL_SENTINEL}>{NULL_LABEL}</option>
              )}
            </select>
          </div>

          {/* KPI Validity Mode */}
          <div>
            <label className="block text-[11px] font-medium text-[#545D57] mb-1">
              Validez KPI (es_registro_valido_kpi)
            </label>
            <div className="inline-flex rounded-md border border-[#D5D1C7] bg-[#FAF9F5] p-0.5">
              {(
                [
                  { id: 'valid_only', label: 'Solo válidos KPI' },
                  { id: 'all', label: 'Incluir no válidos' },
                  { id: 'excluded_only', label: 'Solo excluidos' },
                ] as Array<{ id: ValidityMode; label: string }>
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChange({ ...filters, validityMode: m.id })}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    filters.validityMode === m.id
                      ? m.id === 'valid_only'
                        ? 'bg-[#2C4A3E] text-white'
                        : 'bg-[#B54D32] text-white'
                      : 'text-[#545D57] hover:text-[#1A211D]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Reset + Export Buttons */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span className="text-xs text-[#6B736E] font-mono-tabular mr-1">
            {filteredCount.toLocaleString('es-ES')} / {totalCount.toLocaleString('es-ES')} reg.
          </span>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#D5D1C7] text-xs font-medium text-[#545D57] hover:text-[#1A211D] hover:bg-[#FAF9F5] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Limpiar
            </button>
          )}

          <button
            type="button"
            onClick={onExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#D5D1C7] bg-white text-xs font-medium text-[#1A211D] hover:bg-[#FAF9F5] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#545D57]" />
            CSV
          </button>

          <button
            type="button"
            onClick={onExportXlsx}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#2C4A3E] text-white text-xs font-semibold hover:bg-[#233B31] whitespace-nowrap shrink-0 cursor-pointer"
            title="Exportar tabla actual a Excel (.xlsx)"
          >
            <Download className="w-3.5 h-3.5" />
            Excel (.xlsx)
          </button>

          <button
            type="button"
            onClick={onExportRawXlsx}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#D5D1C7] bg-[#FAF9F5] text-xs font-medium text-[#545D57] hover:text-[#1A211D] whitespace-nowrap shrink-0 cursor-pointer"
            title="Exportar registros filtrados completos de ventas_integradas a Excel"
          >
            Detalle (.xlsx)
          </button>
        </div>
      </div>
    </section>
  );
};
