import * as XLSX from 'xlsx';
import { VentaIntegradaRow } from '../types/bigquery';
import {
  NuevoSourceBreakdownRow,
  SomosFrutaCatalogProduct,
} from '../types/analisisNuevo';
import { CoherenceAuditRow, evaluateRowCoherence } from './analytics';

export interface ExportColumn<T> {
  header: string;
  accessor: (row: T) => string | number | boolean | null | undefined;
  type?: 'string' | 'currency' | 'percent' | 'number' | 'integer' | 'date' | 'boolean';
}

function sanitizeFilename(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function formatCsvValue(val: string | number | boolean | null | undefined): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return '';
    return String(val);
  }
  const str = String(val);
  if (str.includes('"') || str.includes(',') || str.includes(';') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportToCsv<T>(
  rows: T[],
  columns: ExportColumn<T>[],
  filenamePrefix: string
): void {
  const headerLine = columns.map((c) => formatCsvValue(c.header)).join(';');
  const dataLines = rows.map((row) =>
    columns.map((col) => formatCsvValue(col.accessor(row))).join(';')
  );
  const csvContent = '\uFEFF' + [headerLine, ...dataLines].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `${sanitizeFilename(filenamePrefix)}_${stamp}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface ExportSheet<T = any> {
  sheetName: string;
  rows: T[];
  columns: ExportColumn<T>[];
}

function buildStyledSheet<T>(rows: T[], columns: ExportColumn<T>[]): XLSX.WorkSheet {
  const headers = columns.map((c) => c.header);
  const aoa: Array<Array<string | number | boolean | Date | null>> = [headers];

  for (const row of rows) {
    const line = columns.map((col) => {
      const raw = col.accessor(row);
      if (raw === null || raw === undefined) return null;
      if (col.type === 'date' && typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw)) {
        const [y, m, d] = raw.split('-').map(Number);
        return new Date(Date.UTC(y, m - 1, d));
      }
      if (col.type === 'percent' && typeof raw === 'number') {
        return raw / 100;
      }
      return raw;
    });
    aoa.push(line);
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa, { cellDates: true });

  const range = XLSX.utils.decode_range(ws['!ref'] || 'A1');
  for (let r = 1; r <= range.e.r; r++) {
    for (let c = 0; c < columns.length; c++) {
      const cellRef = XLSX.utils.encode_cell({ r, c });
      const cell = ws[cellRef];
      if (!cell || cell.v === null || cell.v === undefined) continue;
      const colType = columns[c].type;
      if (colType === 'currency') {
        cell.t = 'n';
        cell.z = '#,##0.00 "€"';
      } else if (colType === 'percent') {
        cell.t = 'n';
        cell.z = '0.00%';
      } else if (colType === 'integer') {
        cell.t = 'n';
        cell.z = '#,##0';
      } else if (colType === 'number') {
        cell.t = 'n';
        cell.z = '#,##0.00';
      } else if (colType === 'date' && cell.v instanceof Date) {
        cell.t = 'd';
        cell.z = 'yyyy-mm-dd';
      }
    }
  }

  ws['!cols'] = columns.map((col) => ({
    wch: Math.max(14, Math.min(40, col.header.length + 6)),
  }));

  return ws;
}

export function exportMultiSheetXlsx(
  sheets: ExportSheet[],
  filenamePrefix: string
): void {
  const wb = XLSX.utils.book_new();
  const usedNames = new Set<string>();

  for (const sheet of sheets) {
    let baseName = sheet.sheetName.replace(/[\\/?*[\]:]/g, '_').slice(0, 31) || 'Hoja';
    let finalName = baseName;
    let suffix = 2;
    while (usedNames.has(finalName)) {
      const tag = `_${suffix}`;
      finalName = `${baseName.slice(0, 31 - tag.length)}${tag}`;
      suffix += 1;
    }
    usedNames.add(finalName);
    const ws = buildStyledSheet(sheet.rows, sheet.columns);
    XLSX.utils.book_append_sheet(wb, ws, finalName);
  }

  const stamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `${sanitizeFilename(filenamePrefix)}_${stamp}.xlsx`);
}

export function exportToXlsx<T>(
  rows: T[],
  columns: ExportColumn<T>[],
  filenamePrefix: string,
  sheetName = 'Datos'
): void {
  exportMultiSheetXlsx([{ sheetName, rows, columns }], filenamePrefix);
}

export const RAW_VENTAS_EXPORT_COLUMNS: ExportColumn<VentaIntegradaRow>[] = [
  { header: 'id_hecho_registro', accessor: (r) => r.id_hecho_registro, type: 'string' },
  { header: 'origen_sistema', accessor: (r) => r.origen_sistema, type: 'string' },
  { header: 'id_registro_origen', accessor: (r) => r.id_registro_origen, type: 'string' },
  { header: 'id_pedido_origen', accessor: (r) => r.id_pedido_origen, type: 'string' },
  { header: 'fecha_operacion', accessor: (r) => r.fecha_operacion, type: 'date' },
  { header: 'fecha_actualizacion_origen', accessor: (r) => r.fecha_actualizacion_origen, type: 'string' },
  { header: 'id_cliente_origen', accessor: (r) => r.id_cliente_origen, type: 'string' },
  { header: 'nombre_cliente', accessor: (r) => r.nombre_cliente, type: 'string' },
  { header: 'email_cliente', accessor: (r) => r.email_cliente, type: 'string' },
  { header: 'codigo_producto_origen', accessor: (r) => r.codigo_producto_origen, type: 'string' },
  { header: 'codigo_producto_comun', accessor: (r) => r.codigo_producto_comun, type: 'string' },
  { header: 'nombre_producto', accessor: (r) => r.nombre_producto, type: 'string' },
  { header: 'canal_comercial', accessor: (r) => r.canal_comercial, type: 'string' },
  { header: 'pais', accessor: (r) => r.pais, type: 'string' },
  { header: 'region_provincia', accessor: (r) => r.region_provincia, type: 'string' },
  { header: 'estado_origen_normalizado', accessor: (r) => r.estado_origen_normalizado, type: 'string' },
  { header: 'unidades', accessor: (r) => (r.unidades_raw !== undefined ? r.unidades_raw : r.unidades), type: 'number' },
  { header: 'precio_unitario', accessor: (r) => (r.precio_unitario_raw !== undefined ? r.precio_unitario_raw : r.precio_unitario), type: 'currency' },
  { header: 'coste_unitario', accessor: (r) => (r.coste_unitario_raw !== undefined ? r.coste_unitario_raw : r.coste_unitario), type: 'currency' },
  { header: 'importe_neto', accessor: (r) => (r.importe_neto_raw !== undefined ? r.importe_neto_raw : r.importe_neto), type: 'currency' },
  { header: 'coste_total', accessor: (r) => (r.coste_total_raw !== undefined ? r.coste_total_raw : r.coste_total), type: 'currency' },
  { header: 'margen_bruto', accessor: (r) => (r.margen_bruto_raw !== undefined ? r.margen_bruto_raw : r.margen_bruto), type: 'currency' },
  { header: 'porcentaje_margen', accessor: (r) => r.porcentaje_margen, type: 'percent' },
  { header: 'es_registro_valido_kpi', accessor: (r) => r.es_registro_valido_kpi, type: 'boolean' },
  { header: 'es_registro_prueba', accessor: (r) => r.es_registro_prueba, type: 'boolean' },
  { header: 'es_registro_anulado', accessor: (r) => r.es_registro_anulado, type: 'boolean' },
  { header: 'tiene_sufijo_dup_origen', accessor: (r) => r.tiene_sufijo_dup_origen, type: 'boolean' },
  { header: 'tenia_duplicado_id_registro', accessor: (r) => r.tenia_duplicado_id_registro, type: 'boolean' },
  { header: 'es_fecha_valida', accessor: (r) => r.es_fecha_valida, type: 'boolean' },
  { header: 'es_importe_valido', accessor: (r) => r.es_importe_valido, type: 'boolean' },
];

export const COHERENCE_AUDIT_EXPORT_COLUMNS: ExportColumn<CoherenceAuditRow>[] = [
  { header: 'id_hecho_registro', accessor: (item) => item.row.id_hecho_registro, type: 'string' },
  { header: 'origen_sistema', accessor: (item) => item.row.origen_sistema, type: 'string' },
  { header: 'id_pedido_origen', accessor: (item) => item.row.id_pedido_origen, type: 'string' },
  { header: 'fecha_operacion', accessor: (item) => item.row.fecha_operacion, type: 'date' },
  { header: 'codigo_producto_comun', accessor: (item) => item.row.codigo_producto_comun, type: 'string' },
  { header: 'nombre_producto', accessor: (item) => item.row.nombre_producto, type: 'string' },
  { header: 'unidades', accessor: (item) => item.unidades, type: 'number' },
  { header: 'precio_unitario', accessor: (item) => item.precioUnitario, type: 'currency' },
  { header: 'coste_unitario', accessor: (item) => item.costeUnitario, type: 'currency' },
  { header: 'importe_neto', accessor: (item) => item.importeNeto, type: 'currency' },
  { header: 'coste_total', accessor: (item) => item.costeTotal, type: 'currency' },
  { header: 'margen_bruto', accessor: (item) => item.margenBruto, type: 'currency' },
  { header: 'diff_importe_vs_unitario', accessor: (item) => item.diffImporte, type: 'currency' },
  { header: 'diff_coste_vs_unitario', accessor: (item) => item.diffCoste, type: 'currency' },
  { header: 'motivo_revision', accessor: (item) => item.reasonText, type: 'string' },
];

export const QUALITY_AUDIT_WITH_COHERENCE_COLUMNS: ExportColumn<VentaIntegradaRow>[] = [
  ...RAW_VENTAS_EXPORT_COLUMNS,
  {
    header: 'diff_importe_vs_unitario',
    accessor: (r) => evaluateRowCoherence(r).diffImporte,
    type: 'currency',
  },
  {
    header: 'diff_coste_vs_unitario',
    accessor: (r) => evaluateRowCoherence(r).diffCoste,
    type: 'currency',
  },
  {
    header: 'motivo_coherencia_unitaria',
    accessor: (r) => evaluateRowCoherence(r).reasonText,
    type: 'string',
  },
];

export interface NuevoStatusExportRow {
  recurso: string;
  tipo: string;
  ubicacion: string;
  existe: boolean;
  total_registros: number;
  estado_detalle: string;
}

export const NUEVO_STATUS_EXPORT_COLUMNS: ExportColumn<NuevoStatusExportRow>[] = [
  { header: 'recurso', accessor: (r) => r.recurso, type: 'string' },
  { header: 'tipo', accessor: (r) => r.tipo, type: 'string' },
  { header: 'ubicacion', accessor: (r) => r.ubicacion, type: 'string' },
  { header: 'existe', accessor: (r) => r.existe, type: 'boolean' },
  { header: 'total_registros', accessor: (r) => r.total_registros, type: 'integer' },
  { header: 'estado_detalle', accessor: (r) => r.estado_detalle, type: 'string' },
];

export const NUEVO_SOURCE_BREAKDOWN_EXPORT_COLUMNS: ExportColumn<NuevoSourceBreakdownRow>[] = [
  { header: 'origen_sistema', accessor: (r) => r.origenSistema, type: 'string' },
  { header: 'registros', accessor: (r) => r.registros, type: 'integer' },
  { header: 'pedidos_unicos', accessor: (r) => r.pedidosUnicos, type: 'integer' },
  { header: 'unidades', accessor: (r) => r.unidades, type: 'number' },
  { header: 'facturacion_neta', accessor: (r) => r.facturacionNeta, type: 'currency' },
  { header: 'coste_total', accessor: (r) => r.costeTotal, type: 'currency' },
  { header: 'margen_bruto', accessor: (r) => r.margenBruto, type: 'currency' },
  { header: 'margen_porcentual', accessor: (r) => r.margenPorcentual, type: 'percent' },
];

export function buildSomosFrutaCatalogExportColumns(
  rawColumns: string[]
): ExportColumn<SomosFrutaCatalogProduct>[] {
  const baseColumns: ExportColumn<SomosFrutaCatalogProduct>[] = [
    { header: 'codigo', accessor: (r) => r.codigo, type: 'string' },
    { header: 'nombre', accessor: (r) => r.nombre, type: 'string' },
    { header: 'categoria', accessor: (r) => r.categoria, type: 'string' },
    { header: 'formato', accessor: (r) => r.formato, type: 'string' },
    { header: 'precio_base', accessor: (r) => r.precioBase, type: 'currency' },
    { header: 'precio_oferta', accessor: (r) => r.precioOferta, type: 'currency' },
    { header: 'tiene_oferta', accessor: (r) => r.tieneOferta, type: 'boolean' },
    { header: 'oferta_texto', accessor: (r) => r.ofertaTexto, type: 'string' },
    { header: 'precio_suscripcion_5', accessor: (r) => r.precioSuscripcion5, type: 'currency' },
    { header: 'tiene_suscripcion_5', accessor: (r) => r.tieneSuscripcion5, type: 'boolean' },
    { header: 'suscripcion_texto', accessor: (r) => r.suscripcionTexto, type: 'string' },
    { header: 'disponibilidad', accessor: (r) => r.disponibilidad, type: 'string' },
    { header: 'disponible', accessor: (r) => r.disponible, type: 'boolean' },
    { header: 'observaciones_calidad', accessor: (r) => r.observacionesCalidad, type: 'string' },
  ];

  const baseHeaders = new Set(baseColumns.map((c) => c.header.toLowerCase()));
  const extraColumns: ExportColumn<SomosFrutaCatalogProduct>[] = rawColumns.map((col) => ({
    header: baseHeaders.has(col.toLowerCase()) ? `bq_${col}` : col,
    accessor: (r) => r.rawRecord[col],
    type: 'string',
  }));

  return [...baseColumns, ...extraColumns];
}

export function buildDynamicRecordExportColumns(
  columns: string[]
): ExportColumn<Record<string, string | number | boolean | null>>[] {
  return columns.map((col) => ({
    header: col,
    accessor: (r) => r[col],
    type: 'string',
  }));
}

