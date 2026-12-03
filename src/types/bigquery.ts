export type OrigenSistema = 'ERP' | 'SHOP' | string;

export interface VentaIntegradaRow {
  // Identidad y trazabilidad
  id_hecho_registro: string;
  origen_sistema: OrigenSistema;
  id_registro_origen: string | null;
  id_pedido_origen: string | null;
  fecha_operacion: string | null; // YYYY-MM-DD
  fecha_actualizacion_origen: string | null; // ISO timestamp string
  id_cliente_origen: string | null;
  nombre_cliente: string | null;
  email_cliente: string | null;
  codigo_producto_origen: string | null;
  codigo_producto_comun: string | null;
  nombre_producto: string | null;

  // Dimensiones
  canal_comercial: string | null;
  pais: string | null;
  region_provincia: string | null;
  estado_origen_normalizado: string | null;

  // Banderas de calidad y validez
  es_registro_prueba: boolean;
  es_registro_anulado: boolean;
  tiene_sufijo_dup_origen: boolean;
  tenia_duplicado_id_registro: boolean;
  es_fecha_valida: boolean;
  es_importe_valido: boolean;
  es_registro_valido_kpi: boolean;

  // Métricas y cálculos
  unidades: number;
  precio_unitario: number;
  coste_unitario: number;
  importe_neto: number;
  coste_total: number;
  margen_bruto: number;
  porcentaje_margen: number | null;

  // Valores brutos sin coerción a 0 para detectar datos ausentes reales
  unidades_raw?: number | null;
  precio_unitario_raw?: number | null;
  coste_unitario_raw?: number | null;
  importe_neto_raw?: number | null;
  coste_total_raw?: number | null;
  margen_bruto_raw?: number | null;
}

export interface BigQueryConfig {
  projectId: string;
  datasetId: string;
  viewName: string;
  location: string;
  maxRows: number;
}

export interface QueryMetadata {
  jobId: string | null;
  totalRowsFetched: number;
  totalBytesProcessed: number;
  cacheHit: boolean;
  durationMs: number;
  lastUpdatedAt: string;
  truncated: boolean;
}

export interface BigQueryErrorInfo {
  code: number | null;
  status: string;
  reason: string;
  message: string;
  diagnosis: string;
  steps: string[];
  isAuthError: boolean;
}

export type NavSection =
  | 'dashboard'
  | 'temporal'
  | 'fuentes'
  | 'clientes'
  | 'productos'
  | 'canales'
  | 'calidad';

export type Granularity = 'day' | 'week' | 'month';

export type ValidityMode = 'valid_only' | 'all' | 'excluded_only';

export type SystemFilter = 'ALL' | 'ERP' | 'SHOP';

export interface FilterState {
  dateFrom: string;
  dateTo: string;
  granularity: Granularity;
  system: SystemFilter;
  channel: string;
  country: string;
  region: string;
  status: string;
  validityMode: ValidityMode;
  search: string;
}

export interface AggregatedMetrics {
  registros: number;
  pedidosUnicos: number;
  clientesUnicos: number;
  unidades: number;
  facturacionNeta: number;
  costeTotal: number;
  margenBruto: number;
  margenPorcentual: number | null;
  ticketMedio: number | null;
}
