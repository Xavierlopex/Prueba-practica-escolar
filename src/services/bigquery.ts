import {
  BigQueryConfig,
  BigQueryErrorInfo,
  QueryMetadata,
  VentaIntegradaRow,
} from '../types/bigquery';

const BIGQUERY_API_BASE = 'https://bigquery.googleapis.com/bigquery/v2';

export const DEFAULT_BIGQUERY_CONFIG: BigQueryConfig = {
  projectId: 'gen-lang-client-0392910219',
  datasetId: 'analisis',
  viewName: 'ventas_integradas',
  location: 'EU',
  maxRows: 50000,
};

const VALID_PROJECT_RE = /^[a-z0-9][a-z0-9-:.]{2,120}$/i;
const VALID_IDENTIFIER_RE = /^[a-zA-Z_][a-zA-Z0-9_]{0,127}$/;

export function validateBigQueryConfig(config: BigQueryConfig): string | null {
  if (!config.projectId.trim() || !VALID_PROJECT_RE.test(config.projectId.trim())) {
    return 'El ID de proyecto de Google Cloud no tiene un formato válido.';
  }
  if (!config.datasetId.trim() || !VALID_IDENTIFIER_RE.test(config.datasetId.trim())) {
    return 'El nombre del dataset debe contener solo letras, números y guiones bajos.';
  }
  if (!config.viewName.trim() || !VALID_IDENTIFIER_RE.test(config.viewName.trim())) {
    return 'El nombre de la vista o tabla debe contener solo letras, números y guiones bajos.';
  }
  if (!config.location.trim()) {
    return 'La ubicación de BigQuery (por ejemplo, EU) es obligatoria.';
  }
  return null;
}

export const VENTAS_INTEGRADAS_COLUMNS = [
  'id_hecho_registro',
  'origen_sistema',
  'id_registro_origen',
  'id_pedido_origen',
  'fecha_operacion',
  'fecha_actualizacion_origen',
  'id_cliente_origen',
  'nombre_cliente',
  'email_cliente',
  'codigo_producto_origen',
  'codigo_producto_comun',
  'nombre_producto',
  'canal_comercial',
  'pais',
  'region_provincia',
  'estado_origen_normalizado',
  'es_registro_prueba',
  'es_registro_anulado',
  'tiene_sufijo_dup_origen',
  'tenia_duplicado_id_registro',
  'es_fecha_valida',
  'es_importe_valido',
  'es_registro_valido_kpi',
  'unidades',
  'precio_unitario',
  'coste_unitario',
  'importe_neto',
  'coste_total',
  'margen_bruto',
  'porcentaje_margen',
] as const;

interface BigQuerySchemaField {
  name: string;
  type: string;
  mode?: string;
}

interface BigQueryCell {
  v: unknown;
}

interface BigQueryRow {
  f: BigQueryCell[];
}

interface BigQueryQueryResponse {
  kind?: string;
  schema?: { fields?: BigQuerySchemaField[] };
  jobReference?: { projectId?: string; jobId?: string; location?: string };
  totalRows?: string;
  pageToken?: string;
  rows?: BigQueryRow[];
  totalBytesProcessed?: string;
  jobComplete?: boolean;
  cacheHit?: boolean;
  errors?: Array<{ reason?: string; message?: string; location?: string }>;
  error?: {
    code?: number;
    message?: string;
    status?: string;
    errors?: Array<{ reason?: string; message?: string }>;
  };
}

function parseBoolean(val: unknown): boolean {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') return val.toLowerCase() === 'true';
  return false;
}

function parseNumber(val: unknown): number {
  if (val === null || val === undefined || val === '') return 0;
  const num = Number(val);
  return Number.isFinite(num) ? num : 0;
}

function parseNullableNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function parseString(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  const str = String(val).trim();
  return str === '' ? null : str;
}

function parseTimestamp(val: unknown): string | null {
  if (val === null || val === undefined || val === '') return null;
  const str = String(val).trim();
  const epochSec = Number(str);
  if (Number.isFinite(epochSec) && epochSec > 1e8) {
    const d = new Date(epochSec * 1000);
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString();
    }
  }
  const d = new Date(str);
  return Number.isNaN(d.getTime()) ? str : d.toISOString();
}

function mapRawRow(fields: BigQuerySchemaField[], row: BigQueryRow): VentaIntegradaRow {
  const byName: Record<string, unknown> = {};
  fields.forEach((field, idx) => {
    byName[field.name] = row.f?.[idx]?.v ?? null;
  });

  return {
    id_hecho_registro: parseString(byName.id_hecho_registro) ?? '',
    origen_sistema: parseString(byName.origen_sistema) ?? 'DESCONOCIDO',
    id_registro_origen: parseString(byName.id_registro_origen),
    id_pedido_origen: parseString(byName.id_pedido_origen),
    fecha_operacion: parseString(byName.fecha_operacion),
    fecha_actualizacion_origen: parseTimestamp(byName.fecha_actualizacion_origen),
    id_cliente_origen: parseString(byName.id_cliente_origen),
    nombre_cliente: parseString(byName.nombre_cliente),
    email_cliente: parseString(byName.email_cliente),
    codigo_producto_origen: parseString(byName.codigo_producto_origen),
    codigo_producto_comun: parseString(byName.codigo_producto_comun),
    nombre_producto: parseString(byName.nombre_producto),
    canal_comercial: parseString(byName.canal_comercial),
    pais: parseString(byName.pais),
    region_provincia: parseString(byName.region_provincia),
    estado_origen_normalizado: parseString(byName.estado_origen_normalizado),
    es_registro_prueba: parseBoolean(byName.es_registro_prueba),
    es_registro_anulado: parseBoolean(byName.es_registro_anulado),
    tiene_sufijo_dup_origen: parseBoolean(byName.tiene_sufijo_dup_origen),
    tenia_duplicado_id_registro: parseBoolean(byName.tenia_duplicado_id_registro),
    es_fecha_valida: parseBoolean(byName.es_fecha_valida),
    es_importe_valido: parseBoolean(byName.es_importe_valido),
    es_registro_valido_kpi: parseBoolean(byName.es_registro_valido_kpi),
    unidades: parseNumber(byName.unidades),
    precio_unitario: parseNumber(byName.precio_unitario),
    coste_unitario: parseNumber(byName.coste_unitario),
    importe_neto: parseNumber(byName.importe_neto),
    coste_total: parseNumber(byName.coste_total),
    margen_bruto: parseNumber(byName.margen_bruto),
    porcentaje_margen: parseNullableNumber(byName.porcentaje_margen),
    unidades_raw: parseNullableNumber(byName.unidades),
    precio_unitario_raw: parseNullableNumber(byName.precio_unitario),
    coste_unitario_raw: parseNullableNumber(byName.coste_unitario),
    importe_neto_raw: parseNullableNumber(byName.importe_neto),
    coste_total_raw: parseNullableNumber(byName.coste_total),
    margen_bruto_raw: parseNullableNumber(byName.margen_bruto),
  };
}

export function buildBigQueryError(
  httpStatus: number | null,
  payload: BigQueryQueryResponse | null,
  fallbackMessage: string,
  config: BigQueryConfig
): BigQueryErrorInfo {
  const errObj = payload?.error;
  const code = errObj?.code ?? httpStatus;
  const status = errObj?.status ?? (httpStatus ? `HTTP_${httpStatus}` : 'NETWORK_ERROR');
  const reason = errObj?.errors?.[0]?.reason ?? payload?.errors?.[0]?.reason ?? 'unknown';
  const message =
    errObj?.message ?? payload?.errors?.[0]?.message ?? fallbackMessage;
  const fullTarget = `\`${config.projectId}.${config.datasetId}.${config.viewName}\``;

  if (code === 401 || reason === 'authError' || status === 'UNAUTHENTICATED') {
    return {
      code,
      status,
      reason,
      message,
      isAuthError: true,
      diagnosis:
        'La sesión OAuth de solo lectura ha caducado o no incluye permisos válidos para Google BigQuery.',
      steps: [
        'Pulsa "Conectar con Google" para renovar el token OAuth de solo lectura (bigquery.readonly).',
        'Asegúrate de seleccionar la cuenta de Google autorizada con acceso al proyecto.',
      ],
    };
  }

  if (code === 403 || reason === 'accessDenied' || reason === 'billingNotEnabled') {
    const isQuota =
      reason === 'quotaExceeded' ||
      reason === 'rateLimitExceeded' ||
      message.toLowerCase().includes('quota');
    return {
      code,
      status,
      reason,
      message,
      isAuthError: false,
      diagnosis: isQuota
        ? 'Se ha alcanzado un límite temporal de cuota de consultas en BigQuery Sandbox o en el proyecto.'
        : `Tu cuenta de Google no tiene permisos suficientes para ejecutar consultas sobre ${fullTarget} o sobre los datasets origen.`,
      steps: [
        `Verifica en Google Cloud IAM que tu usuario tiene los roles BigQuery Job User en ${config.projectId} y BigQuery Data Viewer en el dataset ${config.datasetId} (y en los datasets origen si la vista los referencia).`,
        'Comprueba que la API de BigQuery está habilitada en el proyecto de trabajo.',
        'Si estás en BigQuery Sandbox sin facturación, espera unos minutos ante límites de cuota o reduce el volumen consultado.',
      ],
    };
  }

  if (code === 404 || reason === 'notFound') {
    return {
      code,
      status,
      reason,
      message,
      isAuthError: false,
      diagnosis: `No se ha encontrado la vista ${fullTarget} en la ubicación ${config.location}.`,
      steps: [
        `Confirma que el proyecto "${config.projectId}", el dataset "${config.datasetId}" y la vista "${config.viewName}" existen exactamente con esos nombres.`,
        `Verifica que el dataset "${config.datasetId}" está ubicado en la región "${config.location}" (EU).`,
        'Usa "Detectar datasets" en Configuración de conexión para seleccionar el dataset correcto en EU.',
      ],
    };
  }

  if (
    message.toLowerCase().includes('location') ||
    message.toLowerCase().includes('was not found in location')
  ) {
    return {
      code,
      status,
      reason,
      message,
      isAuthError: false,
      diagnosis: `Desajuste de ubicación al consultar ${fullTarget}. Las consultas deben ejecutarse en la misma región donde reside el dataset (${config.location}).`,
      steps: [
        `Verifica que tanto la vista ${config.viewName} como las tablas origen referenciadas estén en ubicación EU.`,
        'Revisa la configuración de ubicación en el panel de conexión.',
      ],
    };
  }

  return {
    code,
    status,
    reason,
    message,
    isAuthError: false,
    diagnosis: `Error al consultar BigQuery sobre ${fullTarget} (ubicación ${config.location}).`,
    steps: [
      'Revisa el mensaje técnico devuelto por BigQuery debajo para identificar el campo o permiso afectado.',
      'Comprueba que el esquema de la vista coincide con las columnas esperadas de ventas_integradas.',
      'Pulsa "Reintentar consulta" una vez corregida la configuración.',
    ],
  };
}

export async function fetchVentasIntegradas(
  accessToken: string,
  config: BigQueryConfig,
  onProgress?: (rowsLoaded: number) => void
): Promise<{ rows: VentaIntegradaRow[]; metadata: QueryMetadata }> {
  const validationError = validateBigQueryConfig(config);
  if (validationError) {
    throw {
      code: 400,
      status: 'INVALID_CONFIG',
      reason: 'invalidConfig',
      message: validationError,
      diagnosis: 'La configuración de conexión a BigQuery contiene parámetros inválidos.',
      steps: ['Revisa el ID de proyecto, dataset y nombre de vista en Configuración.'],
      isAuthError: false,
    } satisfies BigQueryErrorInfo;
  }

  const startedAt = performance.now();
  const project = config.projectId.trim();
  const dataset = config.datasetId.trim();
  const view = config.viewName.trim();
  const location = config.location.trim() || 'EU';
  const maxRows = Math.max(100, Math.min(config.maxRows || 50000, 100000));

  const sql = `
    SELECT
      ${VENTAS_INTEGRADAS_COLUMNS.join(',\n      ')}
    FROM \`${project}.${dataset}.${view}\`
    LIMIT ${maxRows}
  `;

  let response: Response;
  let data: BigQueryQueryResponse;
  try {
    response = await fetch(
      `${BIGQUERY_API_BASE}/projects/${encodeURIComponent(project)}/queries`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          query: sql,
          useLegacySql: false,
          location,
          maxResults: 10000,
          timeoutMs: 30000,
        }),
      }
    );
    data = (await response.json()) as BigQueryQueryResponse;
  } catch (networkErr: unknown) {
    const msg =
      networkErr instanceof Error
        ? networkErr.message
        : 'Error de red al conectar con bigquery.googleapis.com';
    throw buildBigQueryError(null, null, msg, config);
  }

  if (!response.ok || data.error) {
    throw buildBigQueryError(response.status, data, 'Error en consulta BigQuery', config);
  }

  const jobId = data.jobReference?.jobId ?? null;

  // Poll if BigQuery job did not complete within initial 30s timeout
  let pollAttempts = 0;
  while (data.jobComplete === false && jobId && pollAttempts < 20) {
    pollAttempts += 1;
    await new Promise((r) => setTimeout(r, 1200));
    const pollRes = await fetch(
      `${BIGQUERY_API_BASE}/projects/${encodeURIComponent(project)}/queries/${encodeURIComponent(
        jobId
      )}?location=${encodeURIComponent(location)}&maxResults=10000`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    data = (await pollRes.json()) as BigQueryQueryResponse;
    if (!pollRes.ok || data.error) {
      throw buildBigQueryError(pollRes.status, data, 'Error esperando resultado de BigQuery', config);
    }
  }

  if (data.jobComplete === false) {
    throw buildBigQueryError(
      504,
      data,
      'La consulta superó el tiempo máximo de espera.',
      config
    );
  }

  const fields = data.schema?.fields ?? [];
  const allRows: VentaIntegradaRow[] = [];

  if (data.rows) {
    for (const r of data.rows) {
      allRows.push(mapRawRow(fields, r));
    }
    onProgress?.(allRows.length);
  }

  let pageToken = data.pageToken;
  while (pageToken && jobId && allRows.length < maxRows) {
    const pageRes = await fetch(
      `${BIGQUERY_API_BASE}/projects/${encodeURIComponent(project)}/queries/${encodeURIComponent(
        jobId
      )}?location=${encodeURIComponent(location)}&pageToken=${encodeURIComponent(
        pageToken
      )}&maxResults=10000`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    const pageData = (await pageRes.json()) as BigQueryQueryResponse;
    if (!pageRes.ok || pageData.error) {
      throw buildBigQueryError(pageRes.status, pageData, 'Error paginando resultados', config);
    }
    if (pageData.rows) {
      for (const r of pageData.rows) {
        allRows.push(mapRawRow(fields, r));
      }
      onProgress?.(allRows.length);
    }
    pageToken = pageData.pageToken;
  }

  const totalAvailable = Number(data.totalRows ?? allRows.length);
  const durationMs = Math.round(performance.now() - startedAt);

  return {
    rows: allRows,
    metadata: {
      jobId,
      totalRowsFetched: allRows.length,
      totalBytesProcessed: Number(data.totalBytesProcessed ?? 0),
      cacheHit: Boolean(data.cacheHit),
      durationMs,
      lastUpdatedAt: new Date().toISOString(),
      truncated: totalAvailable > allRows.length || allRows.length >= maxRows,
    },
  };
}

export interface DiscoveredDataset {
  id: string;
  location: string;
}

export async function listProjectDatasets(
  accessToken: string,
  projectId: string
): Promise<DiscoveredDataset[]> {
  const res = await fetch(
    `${BIGQUERY_API_BASE}/projects/${encodeURIComponent(projectId.trim())}/datasets?maxResults=100`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  const json = await res.json();
  if (!res.ok) {
    throw new Error(json?.error?.message || `Error HTTP ${res.status} al listar datasets`);
  }
  const items: Array<{ datasetReference?: { datasetId?: string }; location?: string }> =
    json.datasets ?? [];
  return items
    .filter((d) => d.datasetReference?.datasetId)
    .map((d) => ({
      id: d.datasetReference!.datasetId!,
      location: d.location ?? 'EU',
    }));
}

export async function listDatasetTables(
  accessToken: string,
  projectId: string,
  datasetId: string
): Promise<Array<{ id: string; type: string }>> {
  const res = await fetch(
    `${BIGQUERY_API_BASE}/projects/${encodeURIComponent(projectId.trim())}/datasets/${encodeURIComponent(
      datasetId.trim()
    )}/tables?maxResults=100`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  const json = await res.json();
  if (!res.ok) {
    throw new Error(json?.error?.message || `Error HTTP ${res.status} al listar vistas/tablas`);
  }
  const items: Array<{ tableReference?: { tableId?: string }; type?: string }> =
    json.tables ?? [];
  return items
    .filter((t) => t.tableReference?.tableId)
    .map((t) => ({
      id: t.tableReference!.tableId!,
      type: t.type ?? 'TABLE',
    }));
}
