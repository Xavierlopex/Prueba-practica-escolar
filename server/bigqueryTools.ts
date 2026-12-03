export interface BigQueryConfigInput {
  projectId: string;
  datasetId: string;
  viewName: string;
  location: string;
  maxRows?: number;
}

export interface BiFilterInput {
  dateFrom: string;
  dateTo: string;
  granularity: 'day' | 'week' | 'month';
  system: 'ALL' | 'ERP' | 'SHOP';
  channel: string;
  country: string;
  region: string;
  status: string;
  validityMode: 'valid_only' | 'all' | 'excluded_only';
  search: string;
}

export class BigQueryToolError extends Error {
  status: number;
  code: string;
  details?: string;

  constructor(status: number, code: string, message: string, details?: string) {
    super(message);
    this.name = 'BigQueryToolError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const BIGQUERY_API_BASE = 'https://bigquery.googleapis.com/bigquery/v2';
const VALID_PROJECT_RE = /^[a-z0-9][a-z0-9-:.]{2,120}$/i;
const VALID_IDENTIFIER_RE = /^[a-zA-Z_][a-zA-Z0-9_]{0,127}$/;
const VALID_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const ALLOWED_DIMENSIONS = [
  'canal_comercial',
  'pais',
  'region_provincia',
  'estado_origen_normalizado',
  'origen_sistema',
] as const;

export type AllowedDimension = (typeof ALLOWED_DIMENSIONS)[number];

export const ALLOWED_SORT_METRICS = [
  'facturacion_neta',
  'margen_bruto',
  'pedidos_unicos',
  'unidades',
] as const;

export type AllowedSortMetric = (typeof ALLOWED_SORT_METRICS)[number];

export const ALLOWED_GRANULARITIES = ['day', 'week', 'month'] as const;
export type AllowedGranularity = (typeof ALLOWED_GRANULARITIES)[number];

interface BqQueryParameter {
  name: string;
  parameterType: { type: 'STRING' | 'INT64' | 'BOOL' };
  parameterValue: { value: string };
}

interface BqSchemaField {
  name: string;
  type: string;
}

interface BqQueryResponse {
  schema?: { fields?: BqSchemaField[] };
  jobReference?: { jobId?: string };
  rows?: Array<{ f?: Array<{ v: unknown }> }>;
  jobComplete?: boolean;
  totalBytesProcessed?: string;
  cacheHit?: boolean;
  errors?: Array<{ reason?: string; message?: string }>;
  error?: {
    code?: number;
    status?: string;
    message?: string;
    errors?: Array<{ reason?: string; message?: string }>;
  };
}

function validateAndFormatTarget(config: BigQueryConfigInput): {
  projectId: string;
  datasetId: string;
  viewName: string;
  location: string;
  qualifiedView: string;
} {
  const projectId = String(config?.projectId ?? '').trim();
  const datasetId = String(config?.datasetId ?? '').trim();
  const viewName = String(config?.viewName ?? '').trim();
  const location = String(config?.location ?? 'EU').trim() || 'EU';

  if (!VALID_PROJECT_RE.test(projectId)) {
    throw new BigQueryToolError(
      400,
      'INVALID_BIGQUERY_CONFIG',
      'El ID de proyecto de Google Cloud no tiene un formato válido.'
    );
  }
  if (!VALID_IDENTIFIER_RE.test(datasetId)) {
    throw new BigQueryToolError(
      400,
      'INVALID_BIGQUERY_CONFIG',
      'El nombre del dataset de BigQuery no es válido.'
    );
  }
  if (!VALID_IDENTIFIER_RE.test(viewName)) {
    throw new BigQueryToolError(
      400,
      'INVALID_BIGQUERY_CONFIG',
      'El nombre de la vista o tabla de BigQuery no es válido.'
    );
  }

  return {
    projectId,
    datasetId,
    viewName,
    location,
    qualifiedView: `\`${projectId}.${datasetId}.${viewName}\``,
  };
}

function parseNum(val: unknown): number {
  if (val === null || val === undefined || val === '') return 0;
  const n = Number(val);
  return Number.isFinite(n) ? Number(n.toFixed(4)) : 0;
}

function parseNullableNum(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? Number(n.toFixed(2)) : null;
}

function parseIntVal(val: unknown): number {
  if (val === null || val === undefined || val === '') return 0;
  const n = parseInt(String(val), 10);
  return Number.isFinite(n) ? n : 0;
}

function parseStr(val: unknown, fallback = 'Sin especificar (NULL)'): string {
  if (val === null || val === undefined) return fallback;
  const s = String(val).trim();
  return s === '' ? fallback : s;
}

function buildWhereClause(
  filters: BiFilterInput,
  options?: { ignoreValidity?: boolean; overrideSystem?: 'ALL' | 'ERP' | 'SHOP' }
): { whereSql: string; params: BqQueryParameter[] } {
  const clauses: string[] = ['1 = 1'];
  const params: BqQueryParameter[] = [];

  if (!options?.ignoreValidity) {
    if (filters.validityMode === 'valid_only') {
      clauses.push('es_registro_valido_kpi = TRUE');
    } else if (filters.validityMode === 'excluded_only') {
      clauses.push('es_registro_valido_kpi = FALSE');
    }
  }

  const effectiveSystem = options?.overrideSystem ?? filters.system;
  if (effectiveSystem === 'ERP' || effectiveSystem === 'SHOP') {
    clauses.push('origen_sistema = @filterSystem');
    params.push({
      name: 'filterSystem',
      parameterType: { type: 'STRING' },
      parameterValue: { value: effectiveSystem },
    });
  }

  if (filters.dateFrom && VALID_DATE_RE.test(filters.dateFrom)) {
    clauses.push('fecha_operacion >= DATE(@filterDateFrom)');
    params.push({
      name: 'filterDateFrom',
      parameterType: { type: 'STRING' },
      parameterValue: { value: filters.dateFrom },
    });
  }

  if (filters.dateTo && VALID_DATE_RE.test(filters.dateTo)) {
    clauses.push('fecha_operacion <= DATE(@filterDateTo)');
    params.push({
      name: 'filterDateTo',
      parameterType: { type: 'STRING' },
      parameterValue: { value: filters.dateTo },
    });
  }

  if (filters.channel && filters.channel !== 'ALL') {
    clauses.push("COALESCE(NULLIF(TRIM(canal_comercial), ''), 'Sin especificar (NULL)') = @filterChannel");
    params.push({
      name: 'filterChannel',
      parameterType: { type: 'STRING' },
      parameterValue: { value: filters.channel },
    });
  }

  if (filters.country && filters.country !== 'ALL') {
    clauses.push("COALESCE(NULLIF(TRIM(pais), ''), 'Sin especificar (NULL)') = @filterCountry");
    params.push({
      name: 'filterCountry',
      parameterType: { type: 'STRING' },
      parameterValue: { value: filters.country },
    });
  }

  if (filters.region && filters.region !== 'ALL') {
    clauses.push("COALESCE(NULLIF(TRIM(region_provincia), ''), 'Sin especificar (NULL)') = @filterRegion");
    params.push({
      name: 'filterRegion',
      parameterType: { type: 'STRING' },
      parameterValue: { value: filters.region },
    });
  }

  if (filters.status && filters.status !== 'ALL') {
    clauses.push("COALESCE(NULLIF(TRIM(estado_origen_normalizado), ''), 'Sin especificar (NULL)') = @filterStatus");
    params.push({
      name: 'filterStatus',
      parameterType: { type: 'STRING' },
      parameterValue: { value: filters.status },
    });
  }

  const trimmedSearch = String(filters.search ?? '').trim().toLowerCase();
  if (trimmedSearch.length > 0) {
    // Búsqueda parametrizada solo sobre campos no PII
    clauses.push(`(
      LOWER(COALESCE(nombre_producto, '')) LIKE @filterSearch
      OR LOWER(COALESCE(codigo_producto_comun, '')) LIKE @filterSearch
      OR LOWER(COALESCE(codigo_producto_origen, '')) LIKE @filterSearch
      OR LOWER(COALESCE(canal_comercial, '')) LIKE @filterSearch
      OR LOWER(COALESCE(pais, '')) LIKE @filterSearch
      OR LOWER(COALESCE(region_provincia, '')) LIKE @filterSearch
      OR LOWER(COALESCE(estado_origen_normalizado, '')) LIKE @filterSearch
    )`);
    params.push({
      name: 'filterSearch',
      parameterType: { type: 'STRING' },
      parameterValue: { value: `%${trimmedSearch}%` },
    });
  }

  return {
    whereSql: clauses.join(' AND '),
    params,
  };
}

function classifyBigQueryHttpError(
  httpStatus: number,
  payload: BqQueryResponse | null,
  config: BigQueryConfigInput
): BigQueryToolError {
  const errObj = payload?.error;
  const code = errObj?.code ?? httpStatus;
  const reason = errObj?.errors?.[0]?.reason ?? payload?.errors?.[0]?.reason ?? 'unknown';
  const rawMessage =
    errObj?.message ?? payload?.errors?.[0]?.message ?? `Error HTTP ${httpStatus} en BigQuery`;
  const target = `${config.projectId}.${config.datasetId}.${config.viewName}`;

  if (code === 401 || reason === 'authError' || errObj?.status === 'UNAUTHENTICATED') {
    return new BigQueryToolError(
      401,
      'BIGQUERY_AUTH_ERROR',
      'La sesión OAuth de Google ha caducado o no es válida para BigQuery.',
      rawMessage
    );
  }

  if (code === 404 || reason === 'notFound') {
    return new BigQueryToolError(
      404,
      'BIGQUERY_VIEW_NOT_FOUND',
      `No se encontró la vista ${target} en la ubicación ${config.location}. Verifica que el dataset y la vista existen en BigQuery (EU).`,
      rawMessage
    );
  }

  if (code === 403 || reason === 'accessDenied' || reason === 'billingNotEnabled') {
    const isQuota =
      reason === 'quotaExceeded' ||
      reason === 'rateLimitExceeded' ||
      rawMessage.toLowerCase().includes('quota');
    return new BigQueryToolError(
      403,
      isQuota ? 'BIGQUERY_QUOTA_EXCEEDED' : 'BIGQUERY_ACCESS_DENIED',
      isQuota
        ? 'Se ha alcanzado la cuota temporal de BigQuery Sandbox. Espera unos minutos antes de repetir la consulta.'
        : `Tu cuenta autorizada no tiene permisos de lectura suficientes sobre ${target}.`,
      rawMessage
    );
  }

  return new BigQueryToolError(
    httpStatus >= 400 ? httpStatus : 502,
    'BIGQUERY_QUERY_ERROR',
    `No se pudo ejecutar la consulta controlada sobre ${target}: ${rawMessage}`,
    rawMessage
  );
}

async function runParameterizedQuery(
  accessToken: string,
  config: BigQueryConfigInput,
  sql: string,
  params: BqQueryParameter[]
): Promise<{ rows: Array<Record<string, unknown>>; bytesProcessed: number; cacheHit: boolean }> {
  const target = validateAndFormatTarget(config);

  const response = await fetch(
    `${BIGQUERY_API_BASE}/projects/${encodeURIComponent(target.projectId)}/queries`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        query: sql,
        useLegacySql: false,
        location: target.location,
        parameterMode: 'NAMED',
        queryParameters: params,
        maxResults: 200,
        timeoutMs: 25000,
      }),
    }
  );

  let data: BqQueryResponse | null = null;
  try {
    data = (await response.json()) as BqQueryResponse;
  } catch {
    throw new BigQueryToolError(
      502,
      'BIGQUERY_INVALID_RESPONSE',
      'BigQuery devolvió una respuesta no legible.'
    );
  }

  if (!response.ok || data?.error) {
    throw classifyBigQueryHttpError(response.status, data, config);
  }

  const jobId = data.jobReference?.jobId;
  let attempts = 0;
  while (data.jobComplete === false && jobId && attempts < 15) {
    attempts += 1;
    await new Promise((r) => setTimeout(r, 1000));
    const pollRes = await fetch(
      `${BIGQUERY_API_BASE}/projects/${encodeURIComponent(target.projectId)}/queries/${encodeURIComponent(
        jobId
      )}?location=${encodeURIComponent(target.location)}&maxResults=200`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    const pollJson = (await pollRes.json()) as BqQueryResponse;
    if (!pollRes.ok || pollJson?.error) {
      throw classifyBigQueryHttpError(pollRes.status, pollJson, config);
    }
    data = pollJson;
  }

  if (data.jobComplete === false) {
    throw new BigQueryToolError(
      504,
      'BIGQUERY_TIMEOUT',
      'La consulta agregada en BigQuery tardó demasiado en completarse (posible latencia del entorno Sandbox).'
    );
  }

  const fields = data.schema?.fields ?? [];
  const parsedRows = (data.rows ?? []).map((row) => {
    const obj: Record<string, unknown> = {};
    fields.forEach((f, idx) => {
      obj[f.name] = row.f?.[idx]?.v ?? null;
    });
    return obj;
  });

  return {
    rows: parsedRows,
    bytesProcessed: Number(data.totalBytesProcessed ?? 0),
    cacheHit: Boolean(data.cacheHit),
  };
}

const AGG_METRICS_SELECT = `
  COUNT(*) AS registros,
  COUNT(DISTINCT CASE WHEN id_pedido_origen IS NOT NULL THEN CONCAT(COALESCE(origen_sistema, 'DESCONOCIDO'), '::', id_pedido_origen) END) AS pedidos_unicos,
  COUNT(DISTINCT CASE WHEN id_cliente_origen IS NOT NULL THEN CONCAT(COALESCE(origen_sistema, 'DESCONOCIDO'), '::', id_cliente_origen) END) AS clientes_unicos,
  COALESCE(SUM(unidades), 0) AS unidades,
  COALESCE(SUM(importe_neto), 0) AS facturacion_neta,
  COALESCE(SUM(coste_total), 0) AS coste_total,
  COALESCE(SUM(margen_bruto), 0) AS margen_bruto,
  CASE
    WHEN COALESCE(SUM(importe_neto), 0) > 0
      THEN ((COALESCE(SUM(importe_neto), 0) - COALESCE(SUM(coste_total), 0)) / COALESCE(SUM(importe_neto), 0)) * 100
    ELSE NULL
  END AS margen_porcentual,
  CASE
    WHEN COUNT(DISTINCT CASE WHEN id_pedido_origen IS NOT NULL THEN CONCAT(COALESCE(origen_sistema, 'DESCONOCIDO'), '::', id_pedido_origen) END) > 0
      THEN COALESCE(SUM(importe_neto), 0) / COUNT(DISTINCT CASE WHEN id_pedido_origen IS NOT NULL THEN CONCAT(COALESCE(origen_sistema, 'DESCONOCIDO'), '::', id_pedido_origen) END)
    ELSE NULL
  END AS ticket_medio
`;

function mapAggregateRow(row: Record<string, unknown>) {
  return {
    registros: parseIntVal(row.registros),
    pedidos_unicos: parseIntVal(row.pedidos_unicos),
    clientes_unicos: parseIntVal(row.clientes_unicos),
    unidades: parseNum(row.unidades),
    facturacion_neta: parseNum(row.facturacion_neta),
    coste_total: parseNum(row.coste_total),
    margen_bruto: parseNum(row.margen_bruto),
    margen_porcentual: parseNullableNum(row.margen_porcentual),
    ticket_medio: parseNullableNum(row.ticket_medio),
  };
}

export async function toolGetExecutiveKpis(
  accessToken: string,
  config: BigQueryConfigInput,
  filters: BiFilterInput,
  args: { system?: string }
) {
  const target = validateAndFormatTarget(config);
  const overrideSystem =
    args.system === 'ERP' || args.system === 'SHOP' || args.system === 'ALL'
      ? args.system
      : undefined;
  const { whereSql, params } = buildWhereClause(filters, { overrideSystem });

  const sql = `
    SELECT
      ${AGG_METRICS_SELECT},
      CAST(MIN(fecha_operacion) AS STRING) AS fecha_minima,
      CAST(MAX(fecha_operacion) AS STRING) AS fecha_maxima
    FROM ${target.qualifiedView}
    WHERE ${whereSql}
  `;

  const result = await runParameterizedQuery(accessToken, config, sql, params);
  const row = result.rows[0] ?? {};

  return {
    vista: `${target.projectId}.${target.datasetId}.${target.viewName}`,
    ubicacion: target.location,
    regla_validez: filters.validityMode,
    fecha_minima: parseStr(row.fecha_minima, 'Sin datos'),
    fecha_maxima: parseStr(row.fecha_maxima, 'Sin datos'),
    ...mapAggregateRow(row),
    cache_hit: result.cacheHit,
    bytes_procesados: result.bytesProcessed,
  };
}

export async function toolGetTimeEvolution(
  accessToken: string,
  config: BigQueryConfigInput,
  filters: BiFilterInput,
  args: { granularity?: string; splitBySource?: boolean; limit?: number }
) {
  const target = validateAndFormatTarget(config);
  const granularity: AllowedGranularity = ALLOWED_GRANULARITIES.includes(
    args.granularity as AllowedGranularity
  )
    ? (args.granularity as AllowedGranularity)
    : filters.granularity;

  const splitBySource = Boolean(args.splitBySource);
  const limit = Math.max(1, Math.min(Number(args.limit) || 24, 60));

  const { whereSql, params } = buildWhereClause(filters);
  params.push({
    name: 'limitRows',
    parameterType: { type: 'INT64' },
    parameterValue: { value: String(limit) },
  });

  const periodExpr =
    granularity === 'day'
      ? 'FORMAT_DATE("%Y-%m-%d", fecha_operacion)'
      : granularity === 'week'
        ? 'FORMAT_DATE("%Y-%m-%d", DATE_TRUNC(fecha_operacion, WEEK(MONDAY)))'
        : 'FORMAT_DATE("%Y-%m", DATE_TRUNC(fecha_operacion, MONTH))';

  const sql = `
    SELECT
      ${periodExpr} AS periodo,
      ${splitBySource ? "COALESCE(NULLIF(TRIM(origen_sistema), ''), 'DESCONOCIDO') AS origen_sistema," : ''}
      ${AGG_METRICS_SELECT}
    FROM ${target.qualifiedView}
    WHERE ${whereSql} AND fecha_operacion IS NOT NULL
    GROUP BY periodo ${splitBySource ? ', origen_sistema' : ''}
    ORDER BY periodo ASC ${splitBySource ? ', origen_sistema ASC' : ''}
    LIMIT @limitRows
  `;

  const result = await runParameterizedQuery(accessToken, config, sql, params);

  return {
    granularidad: granularity,
    desglose_por_fuente: splitBySource,
    series: result.rows.map((r) => ({
      periodo: parseStr(r.periodo, 'Sin fecha'),
      ...(splitBySource ? { origen_sistema: parseStr(r.origen_sistema, 'DESCONOCIDO') } : {}),
      ...mapAggregateRow(r),
    })),
  };
}

export async function toolGetSourceComparison(
  accessToken: string,
  config: BigQueryConfigInput,
  filters: BiFilterInput
) {
  const target = validateAndFormatTarget(config);
  const { whereSql, params } = buildWhereClause(filters);

  const sql = `
    SELECT
      COALESCE(NULLIF(TRIM(origen_sistema), ''), 'DESCONOCIDO') AS origen_sistema,
      ${AGG_METRICS_SELECT}
    FROM ${target.qualifiedView}
    WHERE ${whereSql}
    GROUP BY origen_sistema
    ORDER BY facturacion_neta DESC
    LIMIT 10
  `;

  const result = await runParameterizedQuery(accessToken, config, sql, params);
  const totalRevenue = result.rows.reduce((acc, r) => acc + parseNum(r.facturacion_neta), 0);

  return {
    fuentes: result.rows.map((r) => {
      const base = mapAggregateRow(r);
      return {
        origen_sistema: parseStr(r.origen_sistema, 'DESCONOCIDO'),
        ...base,
        cuota_facturacion_pct:
          totalRevenue > 0 ? Number(((base.facturacion_neta / totalRevenue) * 100).toFixed(2)) : null,
      };
    }),
  };
}

export async function toolGetDimensionBreakdown(
  accessToken: string,
  config: BigQueryConfigInput,
  filters: BiFilterInput,
  args: { dimension?: string; orderBy?: string; limit?: number }
) {
  const target = validateAndFormatTarget(config);
  const dimension: AllowedDimension = ALLOWED_DIMENSIONS.includes(
    args.dimension as AllowedDimension
  )
    ? (args.dimension as AllowedDimension)
    : 'canal_comercial';

  const orderBy: AllowedSortMetric = ALLOWED_SORT_METRICS.includes(
    args.orderBy as AllowedSortMetric
  )
    ? (args.orderBy as AllowedSortMetric)
    : 'facturacion_neta';

  const limit = Math.max(1, Math.min(Number(args.limit) || 12, 30));

  const { whereSql, params } = buildWhereClause(filters);
  params.push({
    name: 'limitRows',
    parameterType: { type: 'INT64' },
    parameterValue: { value: String(limit) },
  });

  const dimColumnSqlMap: Record<AllowedDimension, string> = {
    canal_comercial: "COALESCE(NULLIF(TRIM(canal_comercial), ''), 'Sin especificar (NULL)')",
    pais: "COALESCE(NULLIF(TRIM(pais), ''), 'Sin especificar (NULL)')",
    region_provincia: "COALESCE(NULLIF(TRIM(region_provincia), ''), 'Sin especificar (NULL)')",
    estado_origen_normalizado:
      "COALESCE(NULLIF(TRIM(estado_origen_normalizado), ''), 'Sin especificar (NULL)')",
    origen_sistema: "COALESCE(NULLIF(TRIM(origen_sistema), ''), 'Sin especificar (NULL)')",
  };

  const orderColumnSqlMap: Record<AllowedSortMetric, string> = {
    facturacion_neta: 'facturacion_neta DESC',
    margen_bruto: 'margen_bruto DESC',
    pedidos_unicos: 'pedidos_unicos DESC',
    unidades: 'unidades DESC',
  };

  const sql = `
    SELECT
      ${dimColumnSqlMap[dimension]} AS categoria,
      ${AGG_METRICS_SELECT}
    FROM ${target.qualifiedView}
    WHERE ${whereSql}
    GROUP BY categoria
    ORDER BY ${orderColumnSqlMap[orderBy]}
    LIMIT @limitRows
  `;

  const result = await runParameterizedQuery(accessToken, config, sql, params);
  const totalRevenue = result.rows.reduce((acc, r) => acc + parseNum(r.facturacion_neta), 0);

  return {
    dimension,
    ordenado_por: orderBy,
    filas: result.rows.map((r) => {
      const base = mapAggregateRow(r);
      return {
        categoria: parseStr(r.categoria),
        ...base,
        cuota_sobre_top_pct:
          totalRevenue > 0 ? Number(((base.facturacion_neta / totalRevenue) * 100).toFixed(2)) : null,
      };
    }),
  };
}

export async function toolGetProductRanking(
  accessToken: string,
  config: BigQueryConfigInput,
  filters: BiFilterInput,
  args: { orderBy?: string; direction?: string; limit?: number }
) {
  const target = validateAndFormatTarget(config);
  const orderBy: AllowedSortMetric = ALLOWED_SORT_METRICS.includes(
    args.orderBy as AllowedSortMetric
  )
    ? (args.orderBy as AllowedSortMetric)
    : 'facturacion_neta';

  const dir = args.direction === 'asc' ? 'ASC' : 'DESC';
  const limit = Math.max(1, Math.min(Number(args.limit) || 10, 25));

  const { whereSql, params } = buildWhereClause(filters);
  params.push({
    name: 'limitRows',
    parameterType: { type: 'INT64' },
    parameterValue: { value: String(limit) },
  });

  const orderColumnSqlMap: Record<AllowedSortMetric, string> = {
    facturacion_neta: `facturacion_neta ${dir}`,
    margen_bruto: `margen_bruto ${dir}`,
    pedidos_unicos: `pedidos_unicos ${dir}`,
    unidades: `unidades ${dir}`,
  };

  const sql = `
    SELECT
      COALESCE(NULLIF(TRIM(origen_sistema), ''), 'DESCONOCIDO') AS origen_sistema,
      COALESCE(NULLIF(TRIM(codigo_producto_comun), ''), NULLIF(TRIM(codigo_producto_origen), ''), 'SIN_CODIGO') AS codigo_producto,
      COALESCE(NULLIF(TRIM(nombre_producto), ''), 'Sin especificar (NULL)') AS nombre_producto,
      ${AGG_METRICS_SELECT},
      CASE
        WHEN COALESCE(SUM(unidades), 0) > 0 THEN COALESCE(SUM(importe_neto), 0) / COALESCE(SUM(unidades), 0)
        ELSE NULL
      END AS precio_unitario_medio,
      CASE
        WHEN COALESCE(SUM(unidades), 0) > 0 THEN COALESCE(SUM(coste_total), 0) / COALESCE(SUM(unidades), 0)
        ELSE NULL
      END AS coste_unitario_medio
    FROM ${target.qualifiedView}
    WHERE ${whereSql}
    GROUP BY origen_sistema, codigo_producto, nombre_producto
    ORDER BY ${orderColumnSqlMap[orderBy]}
    LIMIT @limitRows
  `;

  const result = await runParameterizedQuery(accessToken, config, sql, params);

  return {
    ordenado_por: orderBy,
    direccion: dir.toLowerCase(),
    productos: result.rows.map((r) => ({
      origen_sistema: parseStr(r.origen_sistema, 'DESCONOCIDO'),
      codigo_producto: parseStr(r.codigo_producto, 'SIN_CODIGO'),
      nombre_producto: parseStr(r.nombre_producto),
      ...mapAggregateRow(r),
      precio_unitario_medio: parseNullableNum(r.precio_unitario_medio),
      coste_unitario_medio: parseNullableNum(r.coste_unitario_medio),
    })),
  };
}

export async function toolGetDataQualitySummary(
  accessToken: string,
  config: BigQueryConfigInput,
  filters: BiFilterInput
) {
  const target = validateAndFormatTarget(config);
  const { whereSql, params } = buildWhereClause(filters, { ignoreValidity: true });

  const sqlSummary = `
    SELECT
      COUNT(*) AS total_registros,
      COUNTIF(es_registro_valido_kpi = TRUE) AS validos_kpi,
      COUNTIF(es_registro_valido_kpi = FALSE) AS excluidos_kpi,
      COUNTIF(es_registro_prueba = TRUE) AS registros_prueba,
      COUNTIF(es_registro_anulado = TRUE) AS registros_anulados,
      COUNTIF(tiene_sufijo_dup_origen = TRUE) AS sufijo_duplicado_origen,
      COUNTIF(tenia_duplicado_id_registro = TRUE) AS duplicado_id_registro,
      COUNTIF(es_fecha_valida = FALSE OR es_fecha_valida IS NULL) AS fecha_invalida,
      COUNTIF(es_importe_valido = FALSE OR es_importe_valido IS NULL) AS importe_invalido,
      COUNTIF(pais IS NULL OR TRIM(pais) = '') AS sin_pais,
      COUNTIF(region_provincia IS NULL OR TRIM(region_provincia) = '') AS sin_region,
      COUNTIF(canal_comercial IS NULL OR TRIM(canal_comercial) = '') AS sin_canal
    FROM ${target.qualifiedView}
    WHERE ${whereSql}
  `;

  const sqlStatus = `
    SELECT
      COALESCE(NULLIF(TRIM(estado_origen_normalizado), ''), 'Sin especificar (NULL)') AS estado,
      COUNT(*) AS total_registros,
      COUNTIF(es_registro_valido_kpi = TRUE) AS validos_kpi,
      COUNTIF(es_registro_valido_kpi = FALSE) AS excluidos_kpi,
      COALESCE(SUM(CASE WHEN es_registro_valido_kpi = TRUE THEN importe_neto ELSE 0 END), 0) AS facturacion_valida
    FROM ${target.qualifiedView}
    WHERE ${whereSql}
    GROUP BY estado
    ORDER BY total_registros DESC
    LIMIT 15
  `;

  const [summaryRes, statusRes] = await Promise.all([
    runParameterizedQuery(accessToken, config, sqlSummary, params),
    runParameterizedQuery(accessToken, config, sqlStatus, params),
  ]);

  const s = summaryRes.rows[0] ?? {};
  const total = parseIntVal(s.total_registros);
  const validos = parseIntVal(s.validos_kpi);

  return {
    total_registros: total,
    validos_kpi: validos,
    excluidos_kpi: parseIntVal(s.excluidos_kpi),
    tasa_validez_pct: total > 0 ? Number(((validos / total) * 100).toFixed(2)) : null,
    incidencias: {
      registros_prueba: parseIntVal(s.registros_prueba),
      registros_anulados: parseIntVal(s.registros_anulados),
      sufijo_duplicado_origen: parseIntVal(s.sufijo_duplicado_origen),
      duplicado_id_registro: parseIntVal(s.duplicado_id_registro),
      fecha_invalida: parseIntVal(s.fecha_invalida),
      importe_invalido: parseIntVal(s.importe_invalido),
      sin_pais: parseIntVal(s.sin_pais),
      sin_region: parseIntVal(s.sin_region),
      sin_canal: parseIntVal(s.sin_canal),
    },
    distribucion_estados: statusRes.rows.map((r) => ({
      estado: parseStr(r.estado),
      total_registros: parseIntVal(r.total_registros),
      validos_kpi: parseIntVal(r.validos_kpi),
      excluidos_kpi: parseIntVal(r.excluidos_kpi),
      facturacion_valida: parseNum(r.facturacion_valida),
    })),
  };
}
