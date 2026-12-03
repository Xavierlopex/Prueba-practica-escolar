import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Info,
  Search,
} from 'lucide-react';
import { ValidityMode, VentaIntegradaRow } from '../../types/bigquery';
import {
  COHERENCE_TOLERANCE_EUR,
  CoherenceAuditSummary,
  CoherenceFilterMode,
  CoherenceAuditRow,
  computeQualityAudit,
} from '../../utils/analytics';
import {
  formatCurrency,
  formatDateShort,
  formatDecimal,
  formatInteger,
  formatPercent,
  formatTimestamp,
} from '../../utils/format';
import { KpiCard } from '../KpiCard';

export type QualityExportScope =
  | 'audit_with_coherence'
  | 'coherence_filtered'
  | 'audit_only';

interface OperationsQualityViewProps {
  auditRows: VentaIntegradaRow[];
  filteredRowsCount: number;
  validityMode: ValidityMode;
  isGlobalValidOnlyActive: boolean;
  coherenceSummary: CoherenceAuditSummary;
  coherenceFilteredRows: CoherenceAuditRow[];
  coherenceFilter: CoherenceFilterMode;
  onChangeCoherenceFilter: (mode: CoherenceFilterMode) => void;
  coherenceQuery: string;
  onChangeCoherenceQuery: (q: string) => void;
  qualityExportScope: QualityExportScope;
  onChangeQualityExportScope: (scope: QualityExportScope) => void;
  onExportCoherenceCsv: () => void;
  onExportCoherenceXlsx: () => void;
}

type AuditFilter =
  | 'all_issues'
  | 'excluded_kpi'
  | 'prueba'
  | 'anulado'
  | 'sufijo_dup'
  | 'dup_id'
  | 'fecha_invalida'
  | 'importe_invalido'
  | 'valid_kpi'
  | 'all';

const PAGE_SIZE = 30;

function getIssueLabels(r: VentaIntegradaRow): string[] {
  const labels: string[] = [];
  if (r.es_registro_prueba) labels.push('Prueba');
  if (r.es_registro_anulado) labels.push('Anulado');
  if (r.tiene_sufijo_dup_origen) labels.push('Sufijo dup. origen');
  if (r.tenia_duplicado_id_registro) labels.push('Duplicado ID');
  if (!r.es_fecha_valida) labels.push('Fecha inválida');
  if (!r.es_importe_valido) labels.push('Importe inválido');
  if (!r.es_registro_valido_kpi && labels.length === 0) {
    labels.push('Excluido KPI');
  }
  return labels;
}

function renderNullableCurrency(value: number | null): React.ReactNode {
  if (value === null) {
    return (
      <span className="text-[11px] font-medium text-[#B57D29]" title="Valor nulo o ausente en origen">
        Dato ausente
      </span>
    );
  }
  return formatCurrency(value);
}

function renderNullableUnits(value: number | null): React.ReactNode {
  if (value === null) {
    return (
      <span className="text-[11px] font-medium text-[#B57D29]" title="Valor nulo o ausente en origen">
        Dato ausente
      </span>
    );
  }
  return Number.isInteger(value) ? formatInteger(value) : formatDecimal(value);
}

export const OperationsQualityView: React.FC<OperationsQualityViewProps> = ({
  auditRows,
  filteredRowsCount,
  validityMode,
  isGlobalValidOnlyActive,
  coherenceSummary,
  coherenceFilteredRows,
  coherenceFilter,
  onChangeCoherenceFilter,
  coherenceQuery,
  onChangeCoherenceQuery,
  qualityExportScope,
  onChangeQualityExportScope,
  onExportCoherenceCsv,
  onExportCoherenceXlsx,
}) => {
  const [auditFilter, setAuditFilter] = useState<AuditFilter>('all_issues');
  const [page, setPage] = useState(1);
  const [coherencePage, setCoherencePage] = useState(1);

  const summary = useMemo(() => computeQualityAudit(auditRows), [auditRows]);

  const filteredDetail = useMemo(() => {
    return auditRows.filter((r) => {
      switch (auditFilter) {
        case 'all_issues':
          return (
            !r.es_registro_valido_kpi ||
            r.es_registro_prueba ||
            r.es_registro_anulado ||
            r.tiene_sufijo_dup_origen ||
            r.tenia_duplicado_id_registro ||
            !r.es_fecha_valida ||
            !r.es_importe_valido
          );
        case 'excluded_kpi':
          return !r.es_registro_valido_kpi;
        case 'prueba':
          return r.es_registro_prueba;
        case 'anulado':
          return r.es_registro_anulado;
        case 'sufijo_dup':
          return r.tiene_sufijo_dup_origen;
        case 'dup_id':
          return r.tenia_duplicado_id_registro;
        case 'fecha_invalida':
          return !r.es_fecha_valida;
        case 'importe_invalido':
          return !r.es_importe_valido;
        case 'valid_kpi':
          return r.es_registro_valido_kpi;
        case 'all':
        default:
          return true;
      }
    });
  }, [auditRows, auditFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredDetail.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filteredDetail.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  const coherenceTotalPages = Math.max(
    1,
    Math.ceil(coherenceFilteredRows.length / PAGE_SIZE)
  );
  const safeCoherencePage = Math.min(coherencePage, coherenceTotalPages);
  const coherencePageItems = coherenceFilteredRows.slice(
    (safeCoherencePage - 1) * PAGE_SIZE,
    safeCoherencePage * PAGE_SIZE
  );

  const filterButtons: Array<{ id: AuditFilter; label: string; count: number }> = [
    { id: 'all_issues', label: 'Con incidencias / excluidos', count: summary.excluidosKpi },
    { id: 'prueba', label: 'Prueba', count: summary.pruebas },
    { id: 'anulado', label: 'Anulado', count: summary.anulados },
    { id: 'sufijo_dup', label: 'Sufijo dup. origen', count: summary.sufijoDup },
    { id: 'dup_id', label: 'Duplicado ID reg.', count: summary.duplicadoId },
    { id: 'fecha_invalida', label: 'Fecha inválida', count: summary.fechaInvalida },
    { id: 'importe_invalido', label: 'Importe inválido', count: summary.importeInvalido },
    { id: 'valid_kpi', label: 'Válidos KPI', count: summary.validosKpi },
    { id: 'all', label: 'Todos los registros', count: summary.totalRegistros },
  ];

  const coherenceButtons: Array<{
    id: CoherenceFilterMode;
    label: string;
    count: number;
  }> = [
    {
      id: 'all_flagged',
      label: 'Todas las incidencias',
      count: coherenceSummary.totalFlagged,
    },
    {
      id: 'importe_mismatch',
      label: `Desajuste importe (> ${formatCurrency(COHERENCE_TOLERANCE_EUR)})`,
      count: coherenceSummary.importeMismatchCount,
    },
    {
      id: 'coste_mismatch',
      label: `Desajuste coste (> ${formatCurrency(COHERENCE_TOLERANCE_EUR)})`,
      count: coherenceSummary.costeMismatchCount,
    },
    {
      id: 'precio_menor_coste',
      label: 'Precio < coste unitario',
      count: coherenceSummary.precioMenorCosteCount,
    },
    {
      id: 'missing_data',
      label: 'Con dato ausente',
      count: coherenceSummary.missingDataCount,
    },
    {
      id: 'coherent_only',
      label: 'Coherentes',
      count: coherenceSummary.coherentCount,
    },
    {
      id: 'all',
      label: 'Todas evaluadas',
      count: coherenceSummary.totalEvaluated,
    },
  ];

  const validityLabel =
    validityMode === 'valid_only'
      ? 'Solo válidos KPI (es_registro_valido_kpi = TRUE)'
      : validityMode === 'excluded_only'
        ? 'Solo excluidos KPI (es_registro_valido_kpi = FALSE)'
        : 'Todos los estados de validez KPI';

  return (
    <div className="space-y-6">
      {/* Methodology Notice */}
      <div className="bg-[#FAF9F5] border border-[#E2DFD5] rounded-lg px-4 py-3 flex items-start gap-2.5 text-xs text-[#545D57]">
        <Info className="w-4 h-4 text-[#2C4A3E] shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold text-[#1A211D]">
            Auditoría completa sin ocultación de incidencias:{' '}
          </span>
          Los indicadores superiores analizan todos los registros descargados de{' '}
          <span className="font-mono-tabular">ventas_integradas</span> que cumplen tus filtros de
          fecha, sistema, dimensiones y búsqueda, independientemente de{' '}
          <span className="font-mono-tabular">es_registro_valido_kpi</span>
          {isGlobalValidOnlyActive
            ? ' (los demás paneles y la revisión de coherencia unitaria inferior respetan el filtro de validez KPI).'
            : '.'}
        </div>
      </div>

      {/* Audit KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <KpiCard
          label="Total registros auditados"
          value={formatInteger(summary.totalRegistros)}
          subtext={`${formatPercent(summary.porcentajeValidos)} válidos para KPI`}
        />
        <KpiCard
          label="Válidos KPI (TRUE)"
          value={formatInteger(summary.validosKpi)}
          subtext="Incluidos en analítica principal"
          emphasis="olive"
        />
        <KpiCard
          label="Excluidos KPI (FALSE)"
          value={formatInteger(summary.excluidosKpi)}
          subtext={`Importe retenido: ${formatCurrency(summary.importeExcluido)}`}
          emphasis={summary.excluidosKpi > 0 ? 'terracotta' : 'default'}
        />
        <KpiCard
          label="Anulados / Prueba"
          value={`${formatInteger(summary.anulados)} / ${formatInteger(summary.pruebas)}`}
          subtext="es_registro_anulado · es_registro_prueba"
          emphasis={summary.anulados + summary.pruebas > 0 ? 'warning' : 'default'}
        />
        <KpiCard
          label="Sufijo dup. origen"
          value={formatInteger(summary.sufijoDup)}
          subtext="tiene_sufijo_dup_origen = TRUE"
        />
        <KpiCard
          label="Duplicado ID registro"
          value={formatInteger(summary.duplicadoId)}
          subtext="tenia_duplicado_id_registro = TRUE"
        />
        <KpiCard
          label="Fecha inválida"
          value={formatInteger(summary.fechaInvalida)}
          subtext="NOT es_fecha_valida"
          emphasis={summary.fechaInvalida > 0 ? 'terracotta' : 'default'}
        />
        <KpiCard
          label="Importe inválido"
          value={formatInteger(summary.importeInvalido)}
          subtext="NOT es_importe_valido"
          emphasis={summary.importeInvalido > 0 ? 'terracotta' : 'default'}
        />
      </div>

      {/* Breakdown by System & by Normalized Status */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-[#E2DFD5] rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#ECE9E1]">
            <h3 className="text-sm font-semibold text-[#1A211D]">
              Incidencias por sistema origen
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#FAF9F5] text-[#545D57] border-b border-[#ECE9E1]">
                <tr>
                  <th className="text-left font-medium px-4 py-2.5">Sistema</th>
                  <th className="text-right font-medium px-3 py-2.5">Total</th>
                  <th className="text-right font-medium px-3 py-2.5">Válidos</th>
                  <th className="text-right font-medium px-3 py-2.5">Excluidos</th>
                  <th className="text-right font-medium px-3 py-2.5">Prueba</th>
                  <th className="text-right font-medium px-3 py-2.5">Anulados</th>
                  <th className="text-right font-medium px-4 py-2.5">Duplicados</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECE9E1]">
                {summary.bySystem.map((s) => (
                  <tr key={s.origenSistema} className="hover:bg-[#FAF9F5]">
                    <td className="px-4 py-2.5 font-mono-tabular font-semibold text-[#1A211D]">
                      {s.origenSistema}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular">
                      {formatInteger(s.total)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular text-[#2C4A3E]">
                      {formatInteger(s.validos)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular text-[#B54D32]">
                      {formatInteger(s.excluidos)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular">
                      {formatInteger(s.pruebas)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular">
                      {formatInteger(s.anulados)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono-tabular">
                      {formatInteger(s.duplicados)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white border border-[#E2DFD5] rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#ECE9E1]">
            <h3 className="text-sm font-semibold text-[#1A211D]">
              Distribución por estado_origen_normalizado
            </h3>
          </div>
          <div className="overflow-x-auto max-h-[250px] overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#FAF9F5] text-[#545D57] border-b border-[#ECE9E1] sticky top-0">
                <tr>
                  <th className="text-left font-medium px-4 py-2.5">Estado normalizado</th>
                  <th className="text-right font-medium px-3 py-2.5">Registros</th>
                  <th className="text-right font-medium px-3 py-2.5">Válidos KPI</th>
                  <th className="text-right font-medium px-3 py-2.5">Excluidos</th>
                  <th className="text-right font-medium px-4 py-2.5">Importe neto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECE9E1]">
                {summary.byStatus.map((st) => (
                  <tr key={st.estado} className="hover:bg-[#FAF9F5]">
                    <td className="px-4 py-2.5 font-medium text-[#1A211D]">
                      {st.estado}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular">
                      {formatInteger(st.total)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular text-[#2C4A3E]">
                      {formatInteger(st.validos)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular text-[#B54D32]">
                      {formatInteger(st.excluidos)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono-tabular">
                      {formatCurrency(st.importeNeto)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Price, Cost & Unit Margin Coherence Review Block */}
      <section
        aria-label="Revisión de coherencia de precios, costes y márgenes unitarios"
        className="bg-white border border-[#E2DFD5] rounded-lg overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[#ECE9E1] space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-[#1A211D]">
                Revisión de coherencia de precios, costes y márgenes unitarios
              </h3>
              <p className="text-xs text-[#6B736E]">
                Evaluado sobre <span className="font-mono-tabular font-semibold text-[#1A211D]">{formatInteger(filteredRowsCount)}</span>{' '}
                registros filtrados ({validityLabel}). Tolerancia de redondeo: ±0,05 €. Los valores nulos se señalan como{' '}
                <span className="font-medium text-[#B57D29]">Dato ausente</span> sin estimar cifras.
              </p>
            </div>

            {/* Export Scope + Direct Export Actions */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="calidad-export-scope"
                  className="text-[11px] text-[#545D57] whitespace-nowrap"
                >
                  Exportación de sección:
                </label>
                <select
                  id="calidad-export-scope"
                  value={qualityExportScope}
                  onChange={(e) =>
                    onChangeQualityExportScope(e.target.value as QualityExportScope)
                  }
                  className="px-2.5 py-1.5 text-xs bg-[#FAF9F5] border border-[#D5D1C7] rounded-md focus:outline-none focus:border-[#2C4A3E] text-[#1A211D]"
                >
                  <option value="audit_with_coherence">
                    Incluir coherencia en auditoría completa
                  </option>
                  <option value="coherence_filtered">
                    Solo tabla de coherencia filtrada ({formatInteger(coherenceFilteredRows.length)})
                  </option>
                  <option value="audit_only">
                    Solo auditoría de banderas KPI
                  </option>
                </select>
              </div>

              <button
                type="button"
                onClick={onExportCoherenceCsv}
                disabled={coherenceFilteredRows.length === 0}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#D5D1C7] bg-white text-xs font-medium text-[#1A211D] hover:bg-[#FAF9F5] disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
                title="Exportar la tabla filtrada de coherencia unitaria a CSV"
              >
                <Download className="w-3.5 h-3.5 text-[#545D57]" />
                CSV coherencia
              </button>

              <button
                type="button"
                onClick={onExportCoherenceXlsx}
                disabled={coherenceFilteredRows.length === 0}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#2C4A3E] text-white text-xs font-semibold hover:bg-[#233B31] disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
                title="Exportar la tabla filtrada de coherencia unitaria a Excel (.xlsx)"
              >
                <Download className="w-3.5 h-3.5" />
                Excel coherencia
              </button>
            </div>
          </div>

          {/* Summary Counts */}
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
            <KpiCard
              label="Líneas evaluadas"
              value={formatInteger(coherenceSummary.totalEvaluated)}
              subtext="Con filtros y validez activos"
            />
            <KpiCard
              label="Incidencias coherencia"
              value={formatInteger(coherenceSummary.totalWithCoherenceIssues)}
              subtext="Reglas 1, 2 o 3 activadas"
              emphasis={coherenceSummary.totalWithCoherenceIssues > 0 ? 'terracotta' : 'olive'}
            />
            <KpiCard
              label="Desajuste importe neto"
              value={formatInteger(coherenceSummary.importeMismatchCount)}
              subtext={`|Δ| acum.: ${formatCurrency(coherenceSummary.totalAbsDiffImporte)}`}
              emphasis={coherenceSummary.importeMismatchCount > 0 ? 'terracotta' : 'default'}
            />
            <KpiCard
              label="Desajuste coste total"
              value={formatInteger(coherenceSummary.costeMismatchCount)}
              subtext={`|Δ| acum.: ${formatCurrency(coherenceSummary.totalAbsDiffCoste)}`}
              emphasis={coherenceSummary.costeMismatchCount > 0 ? 'terracotta' : 'default'}
            />
            <KpiCard
              label="Precio < coste unit."
              value={formatInteger(coherenceSummary.precioMenorCosteCount)}
              subtext="precio_unitario < coste_unitario"
              emphasis={coherenceSummary.precioMenorCosteCount > 0 ? 'warning' : 'default'}
            />
            <KpiCard
              label="Con dato ausente"
              value={formatInteger(coherenceSummary.missingDataCount)}
              subtext="Campos numéricos nulos"
              emphasis={coherenceSummary.missingDataCount > 0 ? 'warning' : 'default'}
            />
          </div>

          {/* Filter Chips & Local Search */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap gap-1.5">
              {coherenceButtons.map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => {
                    onChangeCoherenceFilter(btn.id);
                    setCoherencePage(1);
                  }}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    coherenceFilter === btn.id
                      ? 'bg-[#2C4A3E] text-white border-[#2C4A3E]'
                      : 'bg-[#FAF9F5] text-[#545D57] border-[#D5D1C7] hover:text-[#1A211D]'
                  }`}
                >
                  {btn.label} ({formatInteger(btn.count)})
                </button>
              ))}
            </div>

            <div className="relative min-w-[230px] flex-1 max-w-[320px]">
              <Search className="w-3.5 h-3.5 text-[#6B736E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={coherenceQuery}
                onChange={(e) => {
                  onChangeCoherenceQuery(e.target.value);
                  setCoherencePage(1);
                }}
                placeholder="Filtrar por ID, pedido, código o producto..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#FAF9F5] border border-[#D5D1C7] rounded-md focus:outline-none focus:border-[#2C4A3E] text-[#1A211D]"
              />
            </div>
          </div>
        </div>

        {/* Filterable Coherence Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#FAF9F5] text-[#545D57] border-b border-[#ECE9E1]">
              <tr>
                <th className="text-left font-medium px-3 py-2.5 whitespace-nowrap">
                  id_hecho_registro
                </th>
                <th className="text-left font-medium px-2.5 py-2.5 whitespace-nowrap">
                  origen_sistema
                </th>
                <th className="text-left font-medium px-2.5 py-2.5 whitespace-nowrap">
                  id_pedido_origen
                </th>
                <th className="text-left font-medium px-2.5 py-2.5 whitespace-nowrap">
                  fecha_operacion
                </th>
                <th className="text-left font-medium px-2.5 py-2.5 whitespace-nowrap">
                  codigo_producto_comun
                </th>
                <th className="text-left font-medium px-2.5 py-2.5 whitespace-nowrap">
                  nombre_producto
                </th>
                <th className="text-right font-medium px-2.5 py-2.5 whitespace-nowrap">
                  unidades
                </th>
                <th className="text-right font-medium px-2.5 py-2.5 whitespace-nowrap">
                  precio_unitario
                </th>
                <th className="text-right font-medium px-2.5 py-2.5 whitespace-nowrap">
                  coste_unitario
                </th>
                <th className="text-right font-medium px-2.5 py-2.5 whitespace-nowrap">
                  importe_neto
                </th>
                <th className="text-right font-medium px-2.5 py-2.5 whitespace-nowrap">
                  coste_total
                </th>
                <th className="text-right font-medium px-2.5 py-2.5 whitespace-nowrap">
                  margen_bruto
                </th>
                <th className="text-left font-medium px-3 py-2.5 whitespace-nowrap">
                  Motivo de revisión
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE9E1]">
              {coherencePageItems.length === 0 ? (
                <tr>
                  <td colSpan={13} className="px-4 py-8 text-center text-[#6B736E]">
                    {coherenceSummary.totalEvaluated === 0
                      ? 'No hay líneas registradas bajo los filtros actuales.'
                      : 'No hay líneas que coincidan con el filtro de coherencia seleccionado.'}
                  </td>
                </tr>
              ) : (
                coherencePageItems.map((item, idx) => {
                  const r = item.row;
                  return (
                    <tr
                      key={
                        r.id_hecho_registro ||
                        `${r.origen_sistema}-${r.id_pedido_origen}-${idx}`
                      }
                      className="hover:bg-[#FAF9F5]"
                    >
                      <td
                        className="px-3 py-2.5 font-mono-tabular text-[11px] text-[#1A211D] max-w-[140px] truncate"
                        title={r.id_hecho_registro}
                      >
                        {r.id_hecho_registro || '—'}
                      </td>
                      <td className="px-2.5 py-2.5 font-mono-tabular font-semibold text-[#1A211D] whitespace-nowrap">
                        {r.origen_sistema}
                      </td>
                      <td
                        className="px-2.5 py-2.5 font-mono-tabular text-[#1A211D] whitespace-nowrap max-w-[120px] truncate"
                        title={r.id_pedido_origen ?? ''}
                      >
                        {r.id_pedido_origen ?? '—'}
                      </td>
                      <td className="px-2.5 py-2.5 font-mono-tabular whitespace-nowrap">
                        {formatDateShort(r.fecha_operacion)}
                      </td>
                      <td
                        className="px-2.5 py-2.5 font-mono-tabular text-[#545D57] whitespace-nowrap max-w-[120px] truncate"
                        title={r.codigo_producto_comun ?? ''}
                      >
                        {r.codigo_producto_comun ?? '—'}
                      </td>
                      <td
                        className="px-2.5 py-2.5 max-w-[180px] truncate text-[#1A211D]"
                        title={r.nombre_producto ?? ''}
                      >
                        {r.nombre_producto ?? 'Sin producto'}
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-mono-tabular whitespace-nowrap">
                        {renderNullableUnits(item.unidades)}
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-mono-tabular whitespace-nowrap">
                        {renderNullableCurrency(item.precioUnitario)}
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-mono-tabular whitespace-nowrap">
                        {renderNullableCurrency(item.costeUnitario)}
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-mono-tabular font-semibold whitespace-nowrap">
                        {renderNullableCurrency(item.importeNeto)}
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-mono-tabular whitespace-nowrap">
                        {renderNullableCurrency(item.costeTotal)}
                      </td>
                      <td
                        className={`px-2.5 py-2.5 text-right font-mono-tabular font-semibold whitespace-nowrap ${
                          item.margenBruto !== null && item.margenBruto < 0
                            ? 'text-[#B54D32]'
                            : 'text-[#1A211D]'
                        }`}
                      >
                        {renderNullableCurrency(item.margenBruto)}
                      </td>
                      <td className="px-3 py-2.5 min-w-[220px]">
                        {!item.isFlagged ? (
                          <span className="inline-flex items-center gap-1.5 text-[#2C4A3E] font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            Coherente
                          </span>
                        ) : item.hasCoherenceIssue ? (
                          <span className="inline-flex items-start gap-1.5 text-[#B54D32] font-medium">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>{item.reasonText}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-start gap-1.5 text-[#8F6521] font-medium">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>{item.reasonText}</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {coherenceTotalPages > 1 && (
          <div className="px-5 py-3 border-t border-[#ECE9E1] flex items-center justify-between text-xs text-[#545D57]">
            <span>
              Página {safeCoherencePage} de {coherenceTotalPages} ·{' '}
              {formatInteger(coherenceFilteredRows.length)} líneas mostradas
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safeCoherencePage <= 1}
                onClick={() => setCoherencePage((p) => Math.max(1, p - 1))}
                className="px-3 py-1 rounded border border-[#D5D1C7] disabled:opacity-40 hover:bg-[#FAF9F5] cursor-pointer"
              >
                Anterior
              </button>
              <button
                type="button"
                disabled={safeCoherencePage >= coherenceTotalPages}
                onClick={() =>
                  setCoherencePage((p) => Math.min(coherenceTotalPages, p + 1))
                }
                className="px-3 py-1 rounded border border-[#D5D1C7] disabled:opacity-40 hover:bg-[#FAF9F5] cursor-pointer"
              >
                Siguiente
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Filterable Line-Level Audit Table */}
      <div className="bg-white border border-[#E2DFD5] rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-[#ECE9E1] space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-[#1A211D]">
              Detalle auditable de registros ({formatInteger(filteredDetail.length)})
            </h3>
            <p className="text-[11px] text-[#6B736E]">
              Trazabilidad mediante id_hecho_registro, fecha_actualizacion_origen y banderas de calidad
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {filterButtons.map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => {
                  setAuditFilter(btn.id);
                  setPage(1);
                }}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  auditFilter === btn.id
                    ? 'bg-[#2C4A3E] text-white border-[#2C4A3E]'
                    : 'bg-[#FAF9F5] text-[#545D57] border-[#D5D1C7] hover:text-[#1A211D]'
                }`}
              >
                {btn.label} ({formatInteger(btn.count)})
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#FAF9F5] text-[#545D57] border-b border-[#ECE9E1]">
              <tr>
                <th className="text-left font-medium px-4 py-2.5">id_hecho_registro</th>
                <th className="text-left font-medium px-3 py-2.5">Origen / Pedido</th>
                <th className="text-left font-medium px-3 py-2.5">Fecha op. / Act.</th>
                <th className="text-left font-medium px-3 py-2.5">Estado</th>
                <th className="text-left font-medium px-3 py-2.5">Cliente / Producto</th>
                <th className="text-right font-medium px-3 py-2.5">Importe neto</th>
                <th className="text-left font-medium px-4 py-2.5">Diagnóstico de calidad</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE9E1]">
              {pageItems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[#6B736E]">
                    No existen registros en esta categoría de auditoría.
                  </td>
                </tr>
              ) : (
                pageItems.map((r, idx) => {
                  const issues = getIssueLabels(r);
                  return (
                    <tr
                      key={r.id_hecho_registro || `${r.origen_sistema}-${r.id_registro_origen}-${idx}`}
                      className="hover:bg-[#FAF9F5]"
                    >
                      <td className="px-4 py-2.5 font-mono-tabular text-[11px] text-[#1A211D] max-w-[160px] truncate" title={r.id_hecho_registro}>
                        {r.id_hecho_registro || '—'}
                      </td>
                      <td className="px-3 py-2.5 font-mono-tabular whitespace-nowrap">
                        <div className="font-semibold text-[#1A211D]">
                          {r.origen_sistema} · {r.id_pedido_origen ?? 'Sin pedido'}
                        </div>
                        <div className="text-[11px] text-[#6B736E]">
                          Reg: {r.id_registro_origen ?? '—'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono-tabular whitespace-nowrap">
                        <div>{formatDateShort(r.fecha_operacion)}</div>
                        <div className="text-[11px] text-[#6B736E]">
                          {formatTimestamp(r.fecha_actualizacion_origen)}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-[#545D57]">
                        {r.estado_origen_normalizado ?? 'NULL'}
                      </td>
                      <td className="px-3 py-2.5 max-w-[210px]">
                        <div className="truncate text-[#1A211D]" title={r.nombre_cliente ?? ''}>
                          {r.nombre_cliente ?? 'Sin cliente'}
                        </div>
                        <div className="text-[11px] text-[#6B736E] truncate" title={r.nombre_producto ?? ''}>
                          {r.nombre_producto ?? 'Sin producto'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-tabular font-semibold">
                        {renderNullableCurrency(
                          r.importe_neto_raw !== undefined ? r.importe_neto_raw : r.importe_neto
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        {r.es_registro_valido_kpi && issues.length === 0 ? (
                          <span className="inline-flex items-center gap-1.5 text-[#2C4A3E] font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            Válido KPI
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-[#B54D32] font-medium">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>{issues.join(' · ')}</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="px-5 py-3 border-t border-[#ECE9E1] flex items-center justify-between text-xs text-[#545D57]">
            <span>
              Página {safePage} de {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1 rounded border border-[#D5D1C7] disabled:opacity-40 hover:bg-[#FAF9F5] cursor-pointer"
              >
                Anterior
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1 rounded border border-[#D5D1C7] disabled:opacity-40 hover:bg-[#FAF9F5] cursor-pointer"
              >
                Siguiente
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
