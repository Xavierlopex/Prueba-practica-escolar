import { BigQueryErrorInfo, VentaIntegradaRow } from './bigquery';

export interface NuevoResourceStatus {
  tableId:
    | 'dim_catalogo_somosfruta_nuevo'
    | 'fact_ventas_somosfruta_nuevo'
    | 'ventas_integradas_con_nuevo';
  exists: boolean;
  tableType: 'TABLE' | 'VIEW' | 'UNKNOWN';
  location: string | null;
  totalRows: number;
  columns: string[];
  lastModifiedAt: string | null;
  error: BigQueryErrorInfo | null;
}

export interface SomosFrutaCatalogProduct {
  rowIndex: number;
  codigo: string | null;
  nombre: string;
  categoria: string | null;
  formato: string | null;
  precioBase: number | null;
  precioOferta: number | null;
  tieneOferta: boolean | null;
  ofertaTexto: string | null;
  precioSuscripcion5: number | null;
  tieneSuscripcion5: boolean | null;
  suscripcionTexto: string | null;
  disponibilidad: string | null;
  disponible: boolean | null;
  observacionesCalidad: string | null;
  rawRecord: Record<string, string | number | boolean | null>;
}

export interface NuevoSourceBreakdownRow {
  origenSistema: string;
  registros: number;
  pedidosUnicos: number;
  unidades: number;
  facturacionNeta: number;
  costeTotal: number;
  margenBruto: number;
  margenPorcentual: number | null;
}

export interface AnalisisNuevoData {
  projectId: string;
  datasetId: 'analisis_nuevo';
  location: string;
  fetchedAt: string;
  catalogStatus: NuevoResourceStatus;
  factVentasStatus: NuevoResourceStatus;
  integradaConNuevoStatus: NuevoResourceStatus;
  catalogColumns: string[];
  catalogProducts: SomosFrutaCatalogProduct[];
  factVentasRows: VentaIntegradaRow[];
  factVentasRawRows: Array<Record<string, string | number | boolean | null>>;
  integradaConNuevoRows: VentaIntegradaRow[];
  integradaConNuevoUsesStandardSchema: boolean;
  integradaConNuevoRawBreakdown: NuevoSourceBreakdownRow[];
  integradaConNuevoRawSummary: {
    registros: number;
    facturacionNeta: number | null;
    costeTotal: number | null;
    margenBruto: number | null;
    unidades: number | null;
    pedidosUnicos: number | null;
    fechaMinima: string | null;
    fechaMaxima: string | null;
  } | null;
}
