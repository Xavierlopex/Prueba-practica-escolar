import {
  AggregatedMetrics,
  FilterState,
  Granularity,
  VentaIntegradaRow,
} from '../types/bigquery';

export const NULL_SENTINEL = '__NULL__';
export const NULL_LABEL = 'Sin especificar (NULL)';

export interface FilterOptions {
  channels: string[];
  countries: string[];
  regions: string[];
  statuses: string[];
  minDate: string;
  maxDate: string;
  hasNullChannel: boolean;
  hasNullCountry: boolean;
  hasNullRegion: boolean;
  hasNullStatus: boolean;
}

export function extractFilterOptions(rows: VentaIntegradaRow[]): FilterOptions {
  const channels = new Set<string>();
  const countries = new Set<string>();
  const regions = new Set<string>();
  const statuses = new Set<string>();
  let minDate = '';
  let maxDate = '';
  let hasNullChannel = false;
  let hasNullCountry = false;
  let hasNullRegion = false;
  let hasNullStatus = false;

  for (const r of rows) {
    if (r.canal_comercial) channels.add(r.canal_comercial);
    else hasNullChannel = true;

    if (r.pais) countries.add(r.pais);
    else hasNullCountry = true;

    if (r.region_provincia) regions.add(r.region_provincia);
    else hasNullRegion = true;

    if (r.estado_origen_normalizado) statuses.add(r.estado_origen_normalizado);
    else hasNullStatus = true;

    if (r.fecha_operacion && /^\d{4}-\d{2}-\d{2}$/.test(r.fecha_operacion)) {
      if (!minDate || r.fecha_operacion < minDate) minDate = r.fecha_operacion;
      if (!maxDate || r.fecha_operacion > maxDate) maxDate = r.fecha_operacion;
    }
  }

  const collator = new Intl.Collator('es', { sensitivity: 'base' });
  return {
    channels: Array.from(channels).sort(collator.compare),
    countries: Array.from(countries).sort(collator.compare),
    regions: Array.from(regions).sort(collator.compare),
    statuses: Array.from(statuses).sort(collator.compare),
    minDate,
    maxDate,
    hasNullChannel,
    hasNullCountry,
    hasNullRegion,
    hasNullStatus,
  };
}

function matchDimension(value: string | null, filterValue: string): boolean {
  if (filterValue === 'ALL') return true;
  if (filterValue === NULL_SENTINEL) return value === null || value === '';
  return value === filterValue;
}

export function applyFilters(
  rows: VentaIntegradaRow[],
  filters: FilterState,
  options?: { ignoreValidity?: boolean }
): VentaIntegradaRow[] {
  const searchTerm = filters.search.trim().toLowerCase();

  return rows.filter((r) => {
    if (!options?.ignoreValidity) {
      if (filters.validityMode === 'valid_only' && !r.es_registro_valido_kpi) {
        return false;
      }
      if (filters.validityMode === 'excluded_only' && r.es_registro_valido_kpi) {
        return false;
      }
    }

    if (filters.system !== 'ALL' && r.origen_sistema !== filters.system) {
      return false;
    }

    if (filters.dateFrom) {
      if (!r.fecha_operacion || r.fecha_operacion < filters.dateFrom) {
        return false;
      }
    }
    if (filters.dateTo) {
      if (!r.fecha_operacion || r.fecha_operacion > filters.dateTo) {
        return false;
      }
    }

    if (!matchDimension(r.canal_comercial, filters.channel)) return false;
    if (!matchDimension(r.pais, filters.country)) return false;
    if (!matchDimension(r.region_provincia, filters.region)) return false;
    if (!matchDimension(r.estado_origen_normalizado, filters.status)) return false;

    if (searchTerm) {
      const haystack = [
        r.id_pedido_origen,
        r.id_registro_origen,
        r.id_hecho_registro,
        r.nombre_cliente,
        r.id_cliente_origen,
        r.email_cliente,
        r.nombre_producto,
        r.codigo_producto_origen,
        r.codigo_producto_comun,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      if (!haystack.includes(searchTerm)) {
        return false;
      }
    }

    return true;
  });
}

class MetricsAccumulator {
  registros = 0;
  pedidosSet = new Set<string>();
  clientesSet = new Set<string>();
  unidades = 0;
  facturacionNeta = 0;
  costeTotal = 0;

  add(r: VentaIntegradaRow): void {
    this.registros += 1;
    if (r.id_pedido_origen) {
      this.pedidosSet.add(`${r.origen_sistema}\u0000${r.id_pedido_origen}`);
    }
    if (r.id_cliente_origen) {
      this.clientesSet.add(`${r.origen_sistema}\u0000${r.id_cliente_origen}`);
    }
    this.unidades += r.unidades;
    this.facturacionNeta += r.importe_neto;
    this.costeTotal += r.coste_total;
  }

  toMetrics(): AggregatedMetrics {
    const pedidosUnicos = this.pedidosSet.size;
    const clientesUnicos = this.clientesSet.size;
    const margenBruto = this.facturacionNeta - this.costeTotal;
    const margenPorcentual =
      this.facturacionNeta > 0
        ? (margenBruto / this.facturacionNeta) * 100
        : null;
    const ticketMedio =
      pedidosUnicos > 0 ? this.facturacionNeta / pedidosUnicos : null;

    return {
      registros: this.registros,
      pedidosUnicos,
      clientesUnicos,
      unidades: this.unidades,
      facturacionNeta: this.facturacionNeta,
      costeTotal: this.costeTotal,
      margenBruto,
      margenPorcentual,
      ticketMedio,
    };
  }
}

export function computeAggregatedMetrics(rows: VentaIntegradaRow[]): AggregatedMetrics {
  const acc = new MetricsAccumulator();
  for (const r of rows) {
    acc.add(r);
  }
  return acc.toMetrics();
}

function getMondayOfISOWeek(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay(); // 0=Sun..6=Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + diffToMonday);
  return dt.toISOString().slice(0, 10);
}

const monthLabelFormatter = new Intl.DateTimeFormat('es-ES', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

function formatPeriodBucket(
  dateStr: string | null,
  granularity: Granularity
): { key: string; label: string } {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return { key: '9999-99-99', label: 'Sin fecha válida' };
  }
  if (granularity === 'day') {
    const [y, m, d] = dateStr.split('-');
    return { key: dateStr, label: `${d}/${m}/${y}` };
  }
  if (granularity === 'week') {
    const monday = getMondayOfISOWeek(dateStr);
    const [y, m, d] = monday.split('-');
    return { key: monday, label: `Sem. ${d}/${m}/${y}` };
  }
  const monthKey = dateStr.slice(0, 7);
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, 1));
  const rawLabel = monthLabelFormatter.format(dt);
  const label = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1);
  return { key: monthKey, label };
}

export interface TimeSeriesPoint extends AggregatedMetrics {
  periodKey: string;
  periodLabel: string;
  erpFacturacion: number;
  shopFacturacion: number;
}

export function computeTimeSeries(
  rows: VentaIntegradaRow[],
  granularity: Granularity
): TimeSeriesPoint[] {
  const map = new Map<
    string,
    {
      label: string;
      acc: MetricsAccumulator;
      erpFacturacion: number;
      shopFacturacion: number;
    }
  >();

  for (const r of rows) {
    const { key, label } = formatPeriodBucket(r.fecha_operacion, granularity);
    let entry = map.get(key);
    if (!entry) {
      entry = {
        label,
        acc: new MetricsAccumulator(),
        erpFacturacion: 0,
        shopFacturacion: 0,
      };
      map.set(key, entry);
    }
    entry.acc.add(r);
    if (r.origen_sistema === 'ERP') {
      entry.erpFacturacion += r.importe_neto;
    } else if (r.origen_sistema === 'SHOP') {
      entry.shopFacturacion += r.importe_neto;
    }
  }

  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([periodKey, entry]) => ({
      periodKey,
      periodLabel: entry.label,
      ...entry.acc.toMetrics(),
      erpFacturacion: entry.erpFacturacion,
      shopFacturacion: entry.shopFacturacion,
    }));
}

export interface SourceSummary extends AggregatedMetrics {
  origenSistema: string;
  registrosConEmail: number;
  porcentajeConEmail: number;
  canalesDistintos: string[];
  paisesDistintos: number;
  regionesInformadas: number;
  porcentajeRegionesInformadas: number;
  productosConCodigoComun: number;
  porcentajeCodigoComun: number;
  shareFacturacion: number;
}

export function computeSourceComparison(rows: VentaIntegradaRow[]): SourceSummary[] {
  const bySource = new Map<
    string,
    {
      acc: MetricsAccumulator;
      registrosConEmail: number;
      canales: Set<string>;
      paises: Set<string>;
      regionesInformadas: number;
      productosConCodigoComun: number;
    }
  >();

  // Ensure ERP and SHOP always appear in deterministic order
  for (const sys of ['ERP', 'SHOP']) {
    bySource.set(sys, {
      acc: new MetricsAccumulator(),
      registrosConEmail: 0,
      canales: new Set(),
      paises: new Set(),
      regionesInformadas: 0,
      productosConCodigoComun: 0,
    });
  }

  let totalFacturacion = 0;
  for (const r of rows) {
    totalFacturacion += r.importe_neto;
    let entry = bySource.get(r.origen_sistema);
    if (!entry) {
      entry = {
        acc: new MetricsAccumulator(),
        registrosConEmail: 0,
        canales: new Set(),
        paises: new Set(),
        regionesInformadas: 0,
        productosConCodigoComun: 0,
      };
      bySource.set(r.origen_sistema, entry);
    }
    entry.acc.add(r);
    if (r.email_cliente) entry.registrosConEmail += 1;
    if (r.canal_comercial) entry.canales.add(r.canal_comercial);
    if (r.pais) entry.paises.add(r.pais);
    if (r.region_provincia) entry.regionesInformadas += 1;
    if (r.codigo_producto_comun) entry.productosConCodigoComun += 1;
  }

  return Array.from(bySource.entries())
    .filter(([sys, entry]) => sys === 'ERP' || sys === 'SHOP' || entry.acc.registros > 0)
    .map(([origenSistema, entry]) => {
      const m = entry.acc.toMetrics();
      const totalReg = m.registros;
      return {
        origenSistema,
        ...m,
        registrosConEmail: entry.registrosConEmail,
        porcentajeConEmail: totalReg > 0 ? (entry.registrosConEmail / totalReg) * 100 : 0,
        canalesDistintos: Array.from(entry.canales).sort(),
        paisesDistintos: entry.paises.size,
        regionesInformadas: entry.regionesInformadas,
        porcentajeRegionesInformadas:
          totalReg > 0 ? (entry.regionesInformadas / totalReg) * 100 : 0,
        productosConCodigoComun: entry.productosConCodigoComun,
        porcentajeCodigoComun:
          totalReg > 0 ? (entry.productosConCodigoComun / totalReg) * 100 : 0,
        shareFacturacion:
          totalFacturacion > 0 ? (m.facturacionNeta / totalFacturacion) * 100 : 0,
      };
    });
}

export interface ClientSummary extends AggregatedMetrics {
  compositeKey: string;
  origenSistema: string;
  idClienteOrigen: string;
  nombreCliente: string;
  emailCliente: string | null;
  canalComercial: string;
  pais: string;
  regionProvincia: string;
}

export function computeClientRows(rows: VentaIntegradaRow[]): ClientSummary[] {
  const map = new Map<
    string,
    {
      origenSistema: string;
      idClienteOrigen: string;
      nombreCliente: string;
      emailCliente: string | null;
      canales: Set<string>;
      paises: Set<string>;
      regiones: Set<string>;
      acc: MetricsAccumulator;
    }
  >();

  for (const r of rows) {
    const clientId = r.id_cliente_origen ?? 'SIN_ID_CLIENTE';
    const key = `${r.origen_sistema}\u0000${clientId}`;
    let entry = map.get(key);
    if (!entry) {
      entry = {
        origenSistema: r.origen_sistema,
        idClienteOrigen: clientId,
        nombreCliente: r.nombre_cliente ?? 'Cliente sin nombre',
        emailCliente: r.email_cliente ?? null,
        canales: new Set(),
        paises: new Set(),
        regiones: new Set(),
        acc: new MetricsAccumulator(),
      };
      map.set(key, entry);
    }
    if (r.nombre_cliente && entry.nombreCliente === 'Cliente sin nombre') {
      entry.nombreCliente = r.nombre_cliente;
    }
    if (r.email_cliente && !entry.emailCliente) {
      entry.emailCliente = r.email_cliente;
    }
    if (r.canal_comercial) entry.canales.add(r.canal_comercial);
    if (r.pais) entry.paises.add(r.pais);
    if (r.region_provincia) entry.regiones.add(r.region_provincia);
    entry.acc.add(r);
  }

  return Array.from(map.entries())
    .map(([compositeKey, entry]) => ({
      compositeKey,
      origenSistema: entry.origenSistema,
      idClienteOrigen: entry.idClienteOrigen,
      nombreCliente: entry.nombreCliente,
      emailCliente: entry.emailCliente,
      canalComercial:
        entry.canales.size > 0
          ? Array.from(entry.canales).join(', ')
          : NULL_LABEL,
      pais:
        entry.paises.size > 0
          ? Array.from(entry.paises).join(', ')
          : NULL_LABEL,
      regionProvincia:
        entry.regiones.size > 0
          ? Array.from(entry.regiones).join(', ')
          : NULL_LABEL,
      ...entry.acc.toMetrics(),
    }))
    .sort((a, b) => b.facturacionNeta - a.facturacionNeta);
}

export interface ProductSummary extends AggregatedMetrics {
  compositeKey: string;
  origenSistema: string;
  codigoProductoComun: string | null;
  codigoProductoOrigen: string | null;
  nombreProducto: string;
  precioUnitarioPonderado: number | null;
  costeUnitarioPonderado: number | null;
  precioUnitarioMin: number | null;
  precioUnitarioMax: number | null;
  costeUnitarioMin: number | null;
  costeUnitarioMax: number | null;
}

export function computeProductRows(rows: VentaIntegradaRow[]): ProductSummary[] {
  const map = new Map<
    string,
    {
      origenSistema: string;
      codigoProductoComun: string | null;
      codigoProductoOrigen: string | null;
      nombreProducto: string;
      acc: MetricsAccumulator;
      minPrecio: number | null;
      maxPrecio: number | null;
      minCoste: number | null;
      maxCoste: number | null;
    }
  >();

  for (const r of rows) {
    const key = [
      r.origen_sistema,
      r.codigo_producto_comun ?? '',
      r.codigo_producto_origen ?? '',
      r.nombre_producto ?? '',
    ].join('\u0000');

    let entry = map.get(key);
    if (!entry) {
      entry = {
        origenSistema: r.origen_sistema,
        codigoProductoComun: r.codigo_producto_comun,
        codigoProductoOrigen: r.codigo_producto_origen,
        nombreProducto: r.nombre_producto ?? 'Producto sin descripción',
        acc: new MetricsAccumulator(),
        minPrecio: null,
        maxPrecio: null,
        minCoste: null,
        maxCoste: null,
      };
      map.set(key, entry);
    }

    entry.acc.add(r);
    if (r.precio_unitario > 0) {
      entry.minPrecio =
        entry.minPrecio === null ? r.precio_unitario : Math.min(entry.minPrecio, r.precio_unitario);
      entry.maxPrecio =
        entry.maxPrecio === null ? r.precio_unitario : Math.max(entry.maxPrecio, r.precio_unitario);
    }
    if (r.coste_unitario > 0) {
      entry.minCoste =
        entry.minCoste === null ? r.coste_unitario : Math.min(entry.minCoste, r.coste_unitario);
      entry.maxCoste =
        entry.maxCoste === null ? r.coste_unitario : Math.max(entry.maxCoste, r.coste_unitario);
    }
  }

  return Array.from(map.entries())
    .map(([compositeKey, entry]) => {
      const m = entry.acc.toMetrics();
      const precioUnitarioPonderado =
        m.unidades !== 0 ? m.facturacionNeta / m.unidades : null;
      const costeUnitarioPonderado =
        m.unidades !== 0 ? m.costeTotal / m.unidades : null;

      return {
        compositeKey,
        origenSistema: entry.origenSistema,
        codigoProductoComun: entry.codigoProductoComun,
        codigoProductoOrigen: entry.codigoProductoOrigen,
        nombreProducto: entry.nombreProducto,
        ...m,
        precioUnitarioPonderado,
        costeUnitarioPonderado,
        precioUnitarioMin: entry.minPrecio,
        precioUnitarioMax: entry.maxPrecio,
        costeUnitarioMin: entry.minCoste,
        costeUnitarioMax: entry.maxCoste,
      };
    })
    .sort((a, b) => b.facturacionNeta - a.facturacionNeta);
}

export interface DimensionRow extends AggregatedMetrics {
  label: string;
  secondaryLabel?: string;
  isMissing: boolean;
  shareFacturacion: number;
}

export function computeDimensionBreakdown(
  rows: VentaIntegradaRow[],
  dimension:
    | 'canal_comercial'
    | 'pais'
    | 'region_provincia'
    | 'estado_origen_normalizado'
    | 'pais_region'
): DimensionRow[] {
  const map = new Map<
    string,
    { label: string; secondaryLabel?: string; isMissing: boolean; acc: MetricsAccumulator }
  >();
  let totalFacturacion = 0;

  for (const r of rows) {
    totalFacturacion += r.importe_neto;
    let key: string;
    let label: string;
    let secondaryLabel: string | undefined;
    let isMissing = false;

    if (dimension === 'pais_region') {
      const p = r.pais ?? NULL_LABEL;
      const reg = r.region_provincia ?? NULL_LABEL;
      key = `${p}\u0000${reg}`;
      label = reg;
      secondaryLabel = p;
      isMissing = !r.pais || !r.region_provincia;
    } else {
      const raw = r[dimension];
      isMissing = !raw;
      label = raw ?? NULL_LABEL;
      key = raw ?? NULL_SENTINEL;
    }

    let entry = map.get(key);
    if (!entry) {
      entry = { label, secondaryLabel, isMissing, acc: new MetricsAccumulator() };
      map.set(key, entry);
    }
    entry.acc.add(r);
  }

  return Array.from(map.values())
    .map((entry) => {
      const m = entry.acc.toMetrics();
      return {
        label: entry.label,
        secondaryLabel: entry.secondaryLabel,
        isMissing: entry.isMissing,
        ...m,
        shareFacturacion:
          totalFacturacion > 0 ? (m.facturacionNeta / totalFacturacion) * 100 : 0,
      };
    })
    .sort((a, b) => b.facturacionNeta - a.facturacionNeta);
}

export interface QualityAuditSummary {
  totalRegistros: number;
  validosKpi: number;
  excluidosKpi: number;
  porcentajeValidos: number;
  pruebas: number;
  anulados: number;
  sufijoDup: number;
  duplicadoId: number;
  fechaInvalida: number;
  importeInvalido: number;
  importeExcluido: number;
  bySystem: Array<{
    origenSistema: string;
    total: number;
    validos: number;
    excluidos: number;
    pruebas: number;
    anulados: number;
    duplicados: number;
    fechaInvalida: number;
    importeInvalido: number;
  }>;
  byStatus: Array<{
    estado: string;
    total: number;
    validos: number;
    excluidos: number;
    importeNeto: number;
  }>;
}

export function computeQualityAudit(rows: VentaIntegradaRow[]): QualityAuditSummary {
  let validosKpi = 0;
  let excluidosKpi = 0;
  let pruebas = 0;
  let anulados = 0;
  let sufijoDup = 0;
  let duplicadoId = 0;
  let fechaInvalida = 0;
  let importeInvalido = 0;
  let importeExcluido = 0;

  const sysMap = new Map<
    string,
    {
      total: number;
      validos: number;
      excluidos: number;
      pruebas: number;
      anulados: number;
      duplicados: number;
      fechaInvalida: number;
      importeInvalido: number;
    }
  >();

  const statusMap = new Map<
    string,
    { total: number; validos: number; excluidos: number; importeNeto: number }
  >();

  for (const r of rows) {
    if (r.es_registro_valido_kpi) {
      validosKpi += 1;
    } else {
      excluidosKpi += 1;
      importeExcluido += r.importe_neto;
    }
    if (r.es_registro_prueba) pruebas += 1;
    if (r.es_registro_anulado) anulados += 1;
    if (r.tiene_sufijo_dup_origen) sufijoDup += 1;
    if (r.tenia_duplicado_id_registro) duplicadoId += 1;
    if (!r.es_fecha_valida) fechaInvalida += 1;
    if (!r.es_importe_valido) importeInvalido += 1;

    let s = sysMap.get(r.origen_sistema);
    if (!s) {
      s = {
        total: 0,
        validos: 0,
        excluidos: 0,
        pruebas: 0,
        anulados: 0,
        duplicados: 0,
        fechaInvalida: 0,
        importeInvalido: 0,
      };
      sysMap.set(r.origen_sistema, s);
    }
    s.total += 1;
    if (r.es_registro_valido_kpi) s.validos += 1;
    else s.excluidos += 1;
    if (r.es_registro_prueba) s.pruebas += 1;
    if (r.es_registro_anulado) s.anulados += 1;
    if (r.tiene_sufijo_dup_origen || r.tenia_duplicado_id_registro) s.duplicados += 1;
    if (!r.es_fecha_valida) s.fechaInvalida += 1;
    if (!r.es_importe_valido) s.importeInvalido += 1;

    const stKey = r.estado_origen_normalizado ?? NULL_LABEL;
    let st = statusMap.get(stKey);
    if (!st) {
      st = { total: 0, validos: 0, excluidos: 0, importeNeto: 0 };
      statusMap.set(stKey, st);
    }
    st.total += 1;
    if (r.es_registro_valido_kpi) st.validos += 1;
    else st.excluidos += 1;
    st.importeNeto += r.importe_neto;
  }

  const totalRegistros = rows.length;
  return {
    totalRegistros,
    validosKpi,
    excluidosKpi,
    porcentajeValidos: totalRegistros > 0 ? (validosKpi / totalRegistros) * 100 : 0,
    pruebas,
    anulados,
    sufijoDup,
    duplicadoId,
    fechaInvalida,
    importeInvalido,
    importeExcluido,
    bySystem: Array.from(sysMap.entries()).map(([origenSistema, stats]) => ({
      origenSistema,
      ...stats,
    })),
    byStatus: Array.from(statusMap.entries())
      .map(([estado, stats]) => ({ estado, ...stats }))
      .sort((a, b) => b.total - a.total),
  };
}

export const COHERENCE_TOLERANCE_EUR = 0.05;

export type CoherenceFilterMode =
  | 'all_flagged'
  | 'importe_mismatch'
  | 'coste_mismatch'
  | 'precio_menor_coste'
  | 'missing_data'
  | 'coherent_only'
  | 'all';

export interface CoherenceAuditRow {
  row: VentaIntegradaRow;
  unidades: number | null;
  precioUnitario: number | null;
  costeUnitario: number | null;
  importeNeto: number | null;
  costeTotal: number | null;
  margenBruto: number | null;
  expectedImporte: number | null;
  diffImporte: number | null;
  expectedCoste: number | null;
  diffCoste: number | null;
  hasImporteMismatch: boolean;
  hasCosteMismatch: boolean;
  hasNegativeUnitMargin: boolean;
  missingFields: string[];
  hasMissingData: boolean;
  hasCoherenceIssue: boolean;
  isFlagged: boolean;
  reasons: string[];
  reasonText: string;
}

export interface CoherenceAuditSummary {
  totalEvaluated: number;
  totalFlagged: number;
  totalWithCoherenceIssues: number;
  importeMismatchCount: number;
  costeMismatchCount: number;
  precioMenorCosteCount: number;
  missingDataCount: number;
  coherentCount: number;
  totalAbsDiffImporte: number;
  totalAbsDiffCoste: number;
  rows: CoherenceAuditRow[];
}

function resolveNullableMetric(val: number, raw?: number | null): number | null {
  if (raw !== undefined) return raw;
  return Number.isFinite(val) ? val : null;
}

function formatSignedEur(diff: number): string {
  const sign = diff >= 0 ? '+' : '−';
  return `${sign}${Math.abs(diff).toLocaleString('es-ES', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} €`;
}

export function evaluateRowCoherence(
  r: VentaIntegradaRow,
  tolerance = COHERENCE_TOLERANCE_EUR
): CoherenceAuditRow {
  const unidades = resolveNullableMetric(r.unidades, r.unidades_raw);
  const precioUnitario = resolveNullableMetric(r.precio_unitario, r.precio_unitario_raw);
  const costeUnitario = resolveNullableMetric(r.coste_unitario, r.coste_unitario_raw);
  const importeNeto = resolveNullableMetric(r.importe_neto, r.importe_neto_raw);
  const costeTotal = resolveNullableMetric(r.coste_total, r.coste_total_raw);
  const margenBruto = resolveNullableMetric(r.margen_bruto, r.margen_bruto_raw);

  const missingFields: string[] = [];
  if (unidades === null) missingFields.push('unidades');
  if (precioUnitario === null) missingFields.push('precio_unitario');
  if (costeUnitario === null) missingFields.push('coste_unitario');
  if (importeNeto === null) missingFields.push('importe_neto');
  if (costeTotal === null) missingFields.push('coste_total');
  const hasMissingData = missingFields.length > 0;

  let expectedImporte: number | null = null;
  let diffImporte: number | null = null;
  let hasImporteMismatch = false;
  if (importeNeto !== null && unidades !== null && precioUnitario !== null) {
    expectedImporte = unidades * precioUnitario;
    diffImporte = importeNeto - expectedImporte;
    hasImporteMismatch = Math.abs(diffImporte) > tolerance + 1e-6;
  }

  let expectedCoste: number | null = null;
  let diffCoste: number | null = null;
  let hasCosteMismatch = false;
  if (costeTotal !== null && unidades !== null && costeUnitario !== null) {
    expectedCoste = unidades * costeUnitario;
    diffCoste = costeTotal - expectedCoste;
    hasCosteMismatch = Math.abs(diffCoste) > tolerance + 1e-6;
  }

  const hasNegativeUnitMargin =
    precioUnitario !== null && costeUnitario !== null
      ? precioUnitario < costeUnitario - 1e-6
      : false;

  const reasons: string[] = [];
  if (hasImporteMismatch && diffImporte !== null) {
    reasons.push(`Desajuste importe neto (${formatSignedEur(diffImporte)})`);
  }
  if (hasCosteMismatch && diffCoste !== null) {
    reasons.push(`Desajuste coste total (${formatSignedEur(diffCoste)})`);
  }
  if (hasNegativeUnitMargin) {
    reasons.push('Precio unitario < coste unitario');
  }
  if (hasMissingData) {
    reasons.push(`Dato ausente (${missingFields.join(', ')})`);
  }

  const hasCoherenceIssue =
    hasImporteMismatch || hasCosteMismatch || hasNegativeUnitMargin;
  const isFlagged = hasCoherenceIssue || hasMissingData;

  return {
    row: r,
    unidades,
    precioUnitario,
    costeUnitario,
    importeNeto,
    costeTotal,
    margenBruto,
    expectedImporte,
    diffImporte,
    expectedCoste,
    diffCoste,
    hasImporteMismatch,
    hasCosteMismatch,
    hasNegativeUnitMargin,
    missingFields,
    hasMissingData,
    hasCoherenceIssue,
    isFlagged,
    reasons,
    reasonText: reasons.length > 0 ? reasons.join(' · ') : 'Coherente',
  };
}

export function computeCoherenceAudit(
  rows: VentaIntegradaRow[],
  tolerance = COHERENCE_TOLERANCE_EUR
): CoherenceAuditSummary {
  let totalFlagged = 0;
  let totalWithCoherenceIssues = 0;
  let importeMismatchCount = 0;
  let costeMismatchCount = 0;
  let precioMenorCosteCount = 0;
  let missingDataCount = 0;
  let coherentCount = 0;
  let totalAbsDiffImporte = 0;
  let totalAbsDiffCoste = 0;

  const evaluated: CoherenceAuditRow[] = [];

  for (const r of rows) {
    const item = evaluateRowCoherence(r, tolerance);
    evaluated.push(item);

    if (item.hasImporteMismatch && item.diffImporte !== null) {
      importeMismatchCount += 1;
      totalAbsDiffImporte += Math.abs(item.diffImporte);
    }
    if (item.hasCosteMismatch && item.diffCoste !== null) {
      costeMismatchCount += 1;
      totalAbsDiffCoste += Math.abs(item.diffCoste);
    }
    if (item.hasNegativeUnitMargin) {
      precioMenorCosteCount += 1;
    }
    if (item.hasMissingData) {
      missingDataCount += 1;
    }
    if (item.hasCoherenceIssue) {
      totalWithCoherenceIssues += 1;
    }
    if (item.isFlagged) {
      totalFlagged += 1;
    } else {
      coherentCount += 1;
    }
  }

  return {
    totalEvaluated: rows.length,
    totalFlagged,
    totalWithCoherenceIssues,
    importeMismatchCount,
    costeMismatchCount,
    precioMenorCosteCount,
    missingDataCount,
    coherentCount,
    totalAbsDiffImporte,
    totalAbsDiffCoste,
    rows: evaluated,
  };
}

export function filterCoherenceRows(
  rows: CoherenceAuditRow[],
  mode: CoherenceFilterMode,
  localQuery = ''
): CoherenceAuditRow[] {
  const q = localQuery.trim().toLowerCase();

  return rows.filter((item) => {
    let matchesMode = true;
    switch (mode) {
      case 'all_flagged':
        matchesMode = item.isFlagged;
        break;
      case 'importe_mismatch':
        matchesMode = item.hasImporteMismatch;
        break;
      case 'coste_mismatch':
        matchesMode = item.hasCosteMismatch;
        break;
      case 'precio_menor_coste':
        matchesMode = item.hasNegativeUnitMargin;
        break;
      case 'missing_data':
        matchesMode = item.hasMissingData;
        break;
      case 'coherent_only':
        matchesMode = !item.isFlagged;
        break;
      case 'all':
      default:
        matchesMode = true;
        break;
    }
    if (!matchesMode) return false;
    if (!q) return true;

    const r = item.row;
    const haystack = [
      r.id_hecho_registro,
      r.origen_sistema,
      r.id_pedido_origen,
      r.codigo_producto_comun,
      r.nombre_producto,
      item.reasonText,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    return haystack.includes(q);
  });
}
