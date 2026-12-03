import {
  BigQueryConfig,
  BigQueryErrorInfo,
  VentaIntegradaRow,
} from '../types/bigquery';
import {
  AnalisisNuevoData,
  NuevoResourceStatus,
  NuevoSourceBreakdownRow,
  SomosFrutaCatalogProduct,
} from '../types/analisisNuevo';
import { buildBigQueryError } from './bigquery';

const BIGQUERY_API_BASE = 'https://bigquery.googleapis.com/bigquery/v2';
export const ANALISIS_NUEVO_DATASET = 'analisis_nuevo' as const;

interface BqTableMetadataResponse {
  kind?: string;
  type?: string;
  location?: string;
  numRows?: string;
  lastModifiedTime?: string;
  schema?: {
    fields?: Array<{ name: string; type: string; mode?: string }>;
  };
  error?: {
    code?: number;
    message?: string;
    status?: string;
    errors?: Array<{ reason?: string; message?: string }>;
  };
}

interface BqQueryResponse {
  schema?: { fields?: Array<{ name: string; type: string }> };
  jobReference?: { jobId?: string };
  rows?: Array<{ f: Array<{ v: unknown }> }>;
  jobComplete?: boolean;
  pageToken?: string;
  totalRows?: string;
  error?: {
    code?: number;
    message?: string;
    status?: string;
    errors?: Array<{ reason?: string; message?: string }>;
  };
}

function normalizeColName(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9_]+/g, '_');
}

function parseCellScalar(val: unknown): string | number | boolean | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  const s = String(val).trim();
  if (s === '') return null;
  return s;
}

function parseNumericStrict(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'boolean') return null;
  const cleaned = String(val)
    .trim()
    .replace(/\s*€\s*/g, '')
    .replace(',', '.');
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function parseBooleanLoose(val: unknown): boolean | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'boolean') return val;
  const low = String(val).trim().toLowerCase();
  if (['true', '1', 'si', 'sí', 'yes', 'activo', 'activa', 'disponible'].includes(low)) {
    return true;
  }
  if (['false', '0', 'no', 'inactivo', 'inactiva', 'agotado', 'no disponible'].includes(low)) {
    return false;
  }
  return null;
}

function pickFirstMatchingValue(
  rawRecord: Record<string, string | number | boolean | null>,
  candidates: string[]
): { key: string; value: string | number | boolean | null } | null {
  const entries = Object.entries(rawRecord);
  for (const cand of candidates) {
    const exact = entries.find(([k]) => normalizeColName(k) === cand);
    if (exact && exact[1] !== null && exact[1] !== '') {
      return { key: exact[0], value: exact[1] };
    }
  }
  for (const cand of candidates) {
    const partial = entries.find(
      ([k, v]) => normalizeColName(k).includes(cand) && v !== null && v !== ''
    );
    if (partial) {
      return { key: partial[0], value: partial[1] };
    }
  }
  return null;
}

function pickFirstMatchingFieldName(
  rawRecord: Record<string, string | number | boolean | null>,
  candidates: string[]
): { key: string; value: string | number | boolean | null } | null {
  const entries = Object.entries(rawRecord);
  for (const cand of candidates) {
    const exact = entries.find(([k]) => normalizeColName(k) === cand);
    if (exact) return { key: exact[0], value: exact[1] };
  }
  for (const cand of candidates) {
    const partial = entries.find(([k]) => normalizeColName(k).includes(cand));
    if (partial) return { key: partial[0], value: partial[1] };
  }
  return null;
}

export function mapSomosFrutaCatalogRow(
  rawRecord: Record<string, string | number | boolean | null>,
  rowIndex: number
): SomosFrutaCatalogProduct {
  const codeHit = pickFirstMatchingValue(rawRecord, [
    'codigo_producto_comun',
    'codigo_producto',
    'codigo_sku',
    'sku',
    'id_producto',
    'codigo',
    'referencia',
  ]);

  const nameHit = pickFirstMatchingValue(rawRecord, [
    'nombre_producto',
    'producto',
    'nombre',
    'titulo',
    'descripcion_corta',
    'descripcion',
  ]);

  const categoryHit = pickFirstMatchingValue(rawRecord, [
    'categoria',
    'familia',
    'gama',
    'tipo_producto',
    'linea',
  ]);

  const formatHit = pickFirstMatchingValue(rawRecord, [
    'formato',
    'peso',
    'envase',
    'gramaje',
    'unidad_venta',
    'presentacion',
  ]);

  const basePriceHit = pickFirstMatchingFieldName(rawRecord, [
    'precio_base',
    'precio_habitual',
    'precio_tarifa',
    'precio_pvp',
    'pvp',
    'precio_unitario',
    'precio_normal',
    'precio',
  ]);

  const offerPriceHit = pickFirstMatchingFieldName(rawRecord, [
    'precio_oferta',
    'precio_promocion',
    'precio_promocional',
    'precio_rebajado',
    'precio_descuento',
    'oferta_precio',
  ]);

  const hasOfferHit = pickFirstMatchingFieldName(rawRecord, [
    'tiene_oferta',
    'en_oferta',
    'oferta_activa',
    'es_oferta',
    'oferta',
    'promocion',
  ]);

  const subPriceHit = pickFirstMatchingFieldName(rawRecord, [
    'precio_suscripcion_5',
    'precio_suscripcion',
    'precio_sub_5',
    'suscripcion_precio',
  ]);

  const subFlagHit = pickFirstMatchingFieldName(rawRecord, [
    'suscripcion_5',
    'tiene_suscripcion_5',
    'admite_suscripcion_5',
    'suscripcion',
    'descuento_suscripcion',
  ]);

  const availHit = pickFirstMatchingFieldName(rawRecord, [
    'disponibilidad',
    'estado_disponibilidad',
    'stock_estado',
    'disponible',
    'en_stock',
    'stock',
  ]);

  const obsHit = pickFirstMatchingValue(rawRecord, [
    'observaciones_calidad',
    'observaciones',
    'nota_calidad',
    'notas_calidad',
    'calidad',
    'incidencia',
    'notas',
    'comentarios',
  ]);

  const precioBase = parseNumericStrict(basePriceHit?.value);
  const precioOferta = parseNumericStrict(offerPriceHit?.value);
  const rawOfferBool = parseBooleanLoose(hasOfferHit?.value);
  const tieneOferta =
    rawOfferBool !== null
      ? rawOfferBool
      : precioOferta !== null && (precioBase === null || precioOferta < precioBase)
        ? true
        : hasOfferHit?.value !== null && hasOfferHit?.value !== undefined
          ? String(hasOfferHit.value).trim().length > 0
          : null;

  const ofertaTexto =
    hasOfferHit?.value !== null &&
    hasOfferHit?.value !== undefined &&
    typeof hasOfferHit.value === 'string' &&
    parseBooleanLoose(hasOfferHit.value) === null
      ? String(hasOfferHit.value)
      : null;

  const precioSuscripcion5 = parseNumericStrict(subPriceHit?.value);
  const rawSubBool = parseBooleanLoose(subFlagHit?.value);
  const tieneSuscripcion5 =
    rawSubBool !== null
      ? rawSubBool
      : precioSuscripcion5 !== null
        ? true
        : subFlagHit?.value !== null && subFlagHit?.value !== undefined
          ? String(subFlagHit.value).trim().length > 0
          : null;

  const suscripcionTexto =
    subFlagHit?.value !== null &&
    subFlagHit?.value !== undefined &&
    typeof subFlagHit.value === 'string' &&
    parseBooleanLoose(subFlagHit.value) === null
      ? String(subFlagHit.value)
      : null;

  const availRaw = availHit?.value ?? null;
  const disponible = parseBooleanLoose(availRaw);
  const disponibilidad =
    availRaw === null || availRaw === undefined
      ? null
      : typeof availRaw === 'boolean'
        ? availRaw
          ? 'Disponible'
          : 'No disponible'
        : String(availRaw);

  return {
    rowIndex,
    codigo: codeHit?.value !== undefined && codeHit?.value !== null ? String(codeHit.value) : null,
    nombre:
      nameHit?.value !== undefined && nameHit?.value !== null
        ? String(nameHit.value)
        : `Producto #${rowIndex + 1}`,
    categoria:
      categoryHit?.value !== undefined && categoryHit?.value !== null
        ? String(categoryHit.value)
        : null,
    formato:
      formatHit?.value !== undefined && formatHit?.value !== null
        ? String(formatHit.value)
        : null,
    precioBase,
    precioOferta,
    tieneOferta,
    ofertaTexto,
    precioSuscripcion5,
    tieneSuscripcion5,
    suscripcionTexto,
    disponibilidad,
    disponible,
    observacionesCalidad:
      obsHit?.value !== undefined && obsHit?.value !== null
        ? String(obsHit.value)
        : null,
    rawRecord,
  };
}

async function fetchTableMetadata(
  accessToken: string,
  projectId: string,
  tableId: NuevoResourceStatus['tableId'],
  fallbackLocation: string
): Promise<NuevoResourceStatus> {
  const cfg: BigQueryConfig = {
    projectId,
    datasetId: ANALISIS_NUEVO_DATASET,
    viewName: tableId,
    location: fallbackLocation,
    maxRows: 50000,
  };

  try {
    const res = await fetch(
      `${BIGQUERY_API_BASE}/projects/${encodeURIComponent(projectId)}/datasets/${encodeURIComponent(
        ANALISIS_NUEVO_DATASET
      )}/tables/${encodeURIComponent(tableId)}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    const json = (await res.json()) as BqTableMetadataResponse;

    if (!res.ok || json.error) {
      return {
        tableId,
        exists: false,
        tableType: 'UNKNOWN',
        location: null,
        totalRows: 0,
        columns: [],
        lastModifiedAt: null,
        error: buildBigQueryError(res.status, json, `No se pudo leer ${tableId}`, cfg),
      };
    }

    const columns = (json.schema?.fields ?? []).map((f) => f.name);
    const rawNumRows = json.numRows ? Number(json.numRows) : 0;
    const modMs = json.lastModifiedTime ? Number(json.lastModifiedTime) : NaN;

    return {
      tableId,
      exists: true,
      tableType:
        json.type === 'VIEW' ? 'VIEW' : json.type === 'TABLE' ? 'TABLE' : 'UNKNOWN',
      location: json.location ?? fallbackLocation,
      totalRows: Number.isFinite(rawNumRows) ? rawNumRows : 0,
      columns,
      lastModifiedAt: Number.isFinite(modMs) ? new Date(modMs).toISOString() : null,
      error: null,
    };
  } catch (err: unknown) {
    return {
      tableId,
      exists: false,
      tableType: 'UNKNOWN',
      location: null,
      totalRows: 0,
      columns: [],
      lastModifiedAt: null,
      error: buildBigQueryError(
        null,
        null,
        err instanceof Error ? err.message : `Error de red consultando ${tableId}`,
        cfg
      ),
    };
  }
}

async function runSimpleReadQuery(
  accessToken: string,
  projectId: string,
  tableId: NuevoResourceStatus['tableId'],
  location: string,
  sql: string,
  maxResults = 5000
): Promise<{
  columns: string[];
  rows: Array<Record<string, string | number | boolean | null>>;
  error: BigQueryErrorInfo | null;
}> {
  const cfg: BigQueryConfig = {
    projectId,
    datasetId: ANALISIS_NUEVO_DATASET,
    viewName: tableId,
    location,
    maxRows: maxResults,
  };

  try {
    const response = await fetch(
      `${BIGQUERY_API_BASE}/projects/${encodeURIComponent(projectId)}/queries`,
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
          maxResults: Math.min(maxResults, 10000),
          timeoutMs: 25000,
        }),
      }
    );

    let data = (await response.json()) as BqQueryResponse;
    if (!response.ok || data.error) {
      return {
        columns: [],
        rows: [],
        error: buildBigQueryError(response.status, data, `Error consultando ${tableId}`, cfg),
      };
    }

    const jobId = data.jobReference?.jobId;
    let attempts = 0;
    while (data.jobComplete === false && jobId && attempts < 15) {
      attempts += 1;
      await new Promise((r) => setTimeout(r, 1000));
      const pollRes = await fetch(
        `${BIGQUERY_API_BASE}/projects/${encodeURIComponent(projectId)}/queries/${encodeURIComponent(
          jobId
        )}?location=${encodeURIComponent(location)}&maxResults=${Math.min(maxResults, 10000)}`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      data = (await pollRes.json()) as BqQueryResponse;
      if (!pollRes.ok || data.error) {
        return {
          columns: [],
          rows: [],
          error: buildBigQueryError(pollRes.status, data, `Error esperando ${tableId}`, cfg),
        };
      }
    }

    if (data.jobComplete === false) {
      return {
        columns: [],
        rows: [],
        error: buildBigQueryError(
          504,
          data,
          `Tiempo de espera agotado al consultar ${tableId}.`,
          cfg
        ),
      };
    }

    const fields = data.schema?.fields ?? [];
    const columns = fields.map((f) => f.name);
    const outRows: Array<Record<string, string | number | boolean | null>> = [];

    const appendRows = (rawRows?: Array<{ f?: Array<{ v: unknown }> }>) => {
      if (!rawRows) return;
      for (const r of rawRows) {
        const rec: Record<string, string | number | boolean | null> = {};
        fields.forEach((f, idx) => {
          rec[f.name] = parseCellScalar(r.f?.[idx]?.v ?? null);
        });
        outRows.push(rec);
      }
    };

    appendRows(data.rows);

    let pageToken = data.pageToken;
    while (pageToken && jobId && outRows.length < maxResults) {
      const pageRes = await fetch(
        `${BIGQUERY_API_BASE}/projects/${encodeURIComponent(projectId)}/queries/${encodeURIComponent(
          jobId
        )}?location=${encodeURIComponent(location)}&pageToken=${encodeURIComponent(
          pageToken
        )}&maxResults=10000`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      const pageData = (await pageRes.json()) as BqQueryResponse;
      if (!pageRes.ok || pageData.error) break;
      appendRows(pageData.rows);
      pageToken = pageData.pageToken;
    }

    return { columns, rows: outRows, error: null };
  } catch (err: unknown) {
    return {
      columns: [],
      rows: [],
      error: buildBigQueryError(
        null,
        null,
        err instanceof Error ? err.message : `Error de red leyendo ${tableId}`,
        cfg
      ),
    };
  }
}

function hasStandardVentasColumns(columns: string[]): boolean {
  const set = new Set(columns.map((c) => c.toLowerCase()));
  return (
    set.has('origen_sistema') &&
    set.has('importe_neto') &&
    set.has('unidades') &&
    set.has('fecha_operacion')
  );
}

function mapGenericToVentaRow(
  rec: Record<string, string | number | boolean | null>,
  idx: number
): VentaIntegradaRow {
  const num = (k: string) => parseNumericStrict(rec[k]) ?? 0;
  const rawNum = (k: string) => parseNumericStrict(rec[k]);
  const str = (k: string) => {
    const v = rec[k];
    return v === null || v === undefined || v === '' ? null : String(v);
  };
  const bool = (k: string, def = true) => parseBooleanLoose(rec[k]) ?? def;

  return {
    id_hecho_registro: str('id_hecho_registro') ?? `nuevo-${idx + 1}`,
    origen_sistema: str('origen_sistema') ?? 'SOMOSFRUTA',
    id_registro_origen: str('id_registro_origen'),
    id_pedido_origen: str('id_pedido_origen'),
    fecha_operacion: str('fecha_operacion'),
    fecha_actualizacion_origen: str('fecha_actualizacion_origen'),
    id_cliente_origen: str('id_cliente_origen'),
    nombre_cliente: str('nombre_cliente'),
    email_cliente: str('email_cliente'),
    codigo_producto_origen: str('codigo_producto_origen'),
    codigo_producto_comun: str('codigo_producto_comun'),
    nombre_producto: str('nombre_producto'),
    canal_comercial: str('canal_comercial'),
    pais: str('pais'),
    region_provincia: str('region_provincia'),
    estado_origen_normalizado: str('estado_origen_normalizado'),
    es_registro_prueba: bool('es_registro_prueba', false),
    es_registro_anulado: bool('es_registro_anulado', false),
    tiene_sufijo_dup_origen: bool('tiene_sufijo_dup_origen', false),
    tenia_duplicado_id_registro: bool('tenia_duplicado_id_registro', false),
    es_fecha_valida: bool('es_fecha_valida', true),
    es_importe_valido: bool('es_importe_valido', true),
    es_registro_valido_kpi: bool('es_registro_valido_kpi', true),
    unidades: num('unidades'),
    precio_unitario: num('precio_unitario'),
    coste_unitario: num('coste_unitario'),
    importe_neto: num('importe_neto'),
    coste_total: num('coste_total'),
    margen_bruto: num('margen_bruto'),
    porcentaje_margen: rawNum('porcentaje_margen'),
    unidades_raw: rawNum('unidades'),
    precio_unitario_raw: rawNum('precio_unitario'),
    coste_unitario_raw: rawNum('coste_unitario'),
    importe_neto_raw: rawNum('importe_neto'),
    coste_total_raw: rawNum('coste_total'),
    margen_bruto_raw: rawNum('margen_bruto'),
  };
}

export async function fetchAnalisisNuevoData(
  accessToken: string,
  config: BigQueryConfig
): Promise<AnalisisNuevoData> {
  const projectId = config.projectId.trim() || 'gen-lang-client-0392910219';
  const location = config.location.trim() || 'EU';

  const [catalogStatus, factVentasStatus, integradaConNuevoStatus] =
    await Promise.all([
      fetchTableMetadata(
        accessToken,
        projectId,
        'dim_catalogo_somosfruta_nuevo',
        location
      ),
      fetchTableMetadata(
        accessToken,
        projectId,
        'fact_ventas_somosfruta_nuevo',
        location
      ),
      fetchTableMetadata(
        accessToken,
        projectId,
        'ventas_integradas_con_nuevo',
        location
      ),
    ]);

  // 1) Catálogo SomosFruta (esperado: 18 productos reales)
  let catalogColumns = catalogStatus.columns;
  let catalogProducts: SomosFrutaCatalogProduct[] = [];
  if (catalogStatus.exists) {
    const catLoc = catalogStatus.location || location;
    const catQuery = await runSimpleReadQuery(
      accessToken,
      projectId,
      'dim_catalogo_somosfruta_nuevo',
      catLoc,
      `SELECT * FROM \`${projectId}.${ANALISIS_NUEVO_DATASET}.dim_catalogo_somosfruta_nuevo\` LIMIT 500`,
      500
    );
    if (catQuery.error) {
      catalogStatus.error = catQuery.error;
    } else {
      catalogColumns = catQuery.columns.length > 0 ? catQuery.columns : catalogColumns;
      catalogStatus.totalRows = catQuery.rows.length;
      catalogProducts = catQuery.rows.map((rec, idx) =>
        mapSomosFrutaCatalogRow(rec, idx)
      );
    }
  }

  // 2) fact_ventas_somosfruta_nuevo (verificar conteo real primero, sin inventar filas si está vacía)
  let factVentasRows: VentaIntegradaRow[] = [];
  let factVentasRawRows: Array<Record<string, string | number | boolean | null>> = [];
  if (factVentasStatus.exists) {
    const factLoc = factVentasStatus.location || location;
    const countQuery = await runSimpleReadQuery(
      accessToken,
      projectId,
      'fact_ventas_somosfruta_nuevo',
      factLoc,
      `SELECT COUNT(*) AS total_registros FROM \`${projectId}.${ANALISIS_NUEVO_DATASET}.fact_ventas_somosfruta_nuevo\``,
      1
    );
    if (countQuery.error) {
      factVentasStatus.error = countQuery.error;
    } else {
      const exactCount =
        parseNumericStrict(countQuery.rows[0]?.total_registros) ?? 0;
      factVentasStatus.totalRows = exactCount;
      if (exactCount > 0) {
        const factLimit = Math.min(config.maxRows || 50000, 50000);
        const rowsQuery = await runSimpleReadQuery(
          accessToken,
          projectId,
          'fact_ventas_somosfruta_nuevo',
          factLoc,
          `SELECT * FROM \`${projectId}.${ANALISIS_NUEVO_DATASET}.fact_ventas_somosfruta_nuevo\` LIMIT ${factLimit}`,
          factLimit
        );
        if (rowsQuery.error) {
          factVentasStatus.error = rowsQuery.error;
        } else {
          factVentasRawRows = rowsQuery.rows;
          if (hasStandardVentasColumns(rowsQuery.columns)) {
            factVentasRows = rowsQuery.rows.map((rec, idx) =>
              mapGenericToVentaRow(rec, idx)
            );
          }
        }
      }
    }
  }

  // 3) ventas_integradas_con_nuevo (vista en EU: conteo real + esquema + muestra o agregados reales)
  let integradaConNuevoRows: VentaIntegradaRow[] = [];
  let integradaConNuevoUsesStandardSchema = false;
  let integradaConNuevoRawBreakdown: NuevoSourceBreakdownRow[] = [];
  let integradaConNuevoRawSummary: AnalisisNuevoData['integradaConNuevoRawSummary'] = null;

  if (integradaConNuevoStatus.exists) {
    const intLoc = integradaConNuevoStatus.location || location;
    const countQuery = await runSimpleReadQuery(
      accessToken,
      projectId,
      'ventas_integradas_con_nuevo',
      intLoc,
      `SELECT COUNT(*) AS total_registros FROM \`${projectId}.${ANALISIS_NUEVO_DATASET}.ventas_integradas_con_nuevo\``,
      1
    );
    if (countQuery.error) {
      integradaConNuevoStatus.error = countQuery.error;
    } else {
      const exactCount =
        parseNumericStrict(countQuery.rows[0]?.total_registros) ?? 0;
      integradaConNuevoStatus.totalRows = exactCount;

      if (exactCount > 0) {
        const colsLower = new Set(
          integradaConNuevoStatus.columns.map((c) => c.toLowerCase())
        );
        integradaConNuevoUsesStandardSchema = hasStandardVentasColumns(
          integradaConNuevoStatus.columns
        );

        if (integradaConNuevoUsesStandardSchema) {
          const maxIntRows = Math.min(config.maxRows || 50000, 50000);
          const rowsQuery = await runSimpleReadQuery(
            accessToken,
            projectId,
            'ventas_integradas_con_nuevo',
            intLoc,
            `SELECT * FROM \`${projectId}.${ANALISIS_NUEVO_DATASET}.ventas_integradas_con_nuevo\` LIMIT ${maxIntRows}`,
            maxIntRows
          );
          if (rowsQuery.error) {
            integradaConNuevoStatus.error = rowsQuery.error;
          } else {
            integradaConNuevoRows = rowsQuery.rows.map((rec, idx) =>
              mapGenericToVentaRow(rec, idx)
            );
          }
        } else {
          // Consulta agregada segura adaptada a las columnas realmente presentes en la vista
          const hasSys = colsLower.has('origen_sistema');
          const hasImp = colsLower.has('importe_neto');
          const hasCost = colsLower.has('coste_total');
          const hasMargin = colsLower.has('margen_bruto');
          const hasUnits = colsLower.has('unidades');
          const hasFecha = colsLower.has('fecha_operacion');
          const hasValid = colsLower.has('es_registro_valido_kpi');

          const whereValid = hasValid ? 'WHERE es_registro_valido_kpi = TRUE' : '';
          const summarySql = `
            SELECT
              COUNT(*) AS registros,
              ${hasImp ? 'SUM(importe_neto)' : 'NULL'} AS facturacion_neta,
              ${hasCost ? 'SUM(coste_total)' : 'NULL'} AS coste_total,
              ${hasMargin ? 'SUM(margen_bruto)' : hasImp && hasCost ? 'SUM(importe_neto) - SUM(coste_total)' : 'NULL'} AS margen_bruto,
              ${hasUnits ? 'SUM(unidades)' : 'NULL'} AS unidades,
              ${hasFecha ? 'CAST(MIN(fecha_operacion) AS STRING)' : 'NULL'} AS fecha_minima,
              ${hasFecha ? 'CAST(MAX(fecha_operacion) AS STRING)' : 'NULL'} AS fecha_maxima
            FROM \`${projectId}.${ANALISIS_NUEVO_DATASET}.ventas_integradas_con_nuevo\`
            ${whereValid}
          `;
          const sumRes = await runSimpleReadQuery(
            accessToken,
            projectId,
            'ventas_integradas_con_nuevo',
            intLoc,
            summarySql,
            1
          );
          if (!sumRes.error && sumRes.rows[0]) {
            const s = sumRes.rows[0];
            integradaConNuevoRawSummary = {
              registros: parseNumericStrict(s.registros) ?? 0,
              facturacionNeta: parseNumericStrict(s.facturacion_neta),
              costeTotal: parseNumericStrict(s.coste_total),
              margenBruto: parseNumericStrict(s.margen_bruto),
              unidades: parseNumericStrict(s.unidades),
              pedidosUnicos: null,
              fechaMinima: s.fecha_minima ? String(s.fecha_minima) : null,
              fechaMaxima: s.fecha_maxima ? String(s.fecha_maxima) : null,
            };
          }

          if (hasSys) {
            const sysSql = `
              SELECT
                COALESCE(NULLIF(TRIM(CAST(origen_sistema AS STRING)), ''), 'DESCONOCIDO') AS origen_sistema,
                COUNT(*) AS registros,
                ${hasImp ? 'SUM(importe_neto)' : '0'} AS facturacion_neta,
                ${hasCost ? 'SUM(coste_total)' : '0'} AS coste_total,
                ${hasUnits ? 'SUM(unidades)' : '0'} AS unidades
              FROM \`${projectId}.${ANALISIS_NUEVO_DATASET}.ventas_integradas_con_nuevo\`
              ${whereValid}
              GROUP BY origen_sistema
              ORDER BY facturacion_neta DESC
              LIMIT 20
            `;
            const sysRes = await runSimpleReadQuery(
              accessToken,
              projectId,
              'ventas_integradas_con_nuevo',
              intLoc,
              sysSql,
              20
            );
            if (!sysRes.error) {
              integradaConNuevoRawBreakdown = sysRes.rows.map((r) => {
                const rev = parseNumericStrict(r.facturacion_neta) ?? 0;
                const cost = parseNumericStrict(r.coste_total) ?? 0;
                const mb = rev - cost;
                return {
                  origenSistema: String(r.origen_sistema ?? 'DESCONOCIDO'),
                  registros: parseNumericStrict(r.registros) ?? 0,
                  pedidosUnicos: 0,
                  unidades: parseNumericStrict(r.unidades) ?? 0,
                  facturacionNeta: rev,
                  costeTotal: cost,
                  margenBruto: mb,
                  margenPorcentual: rev > 0 ? (mb / rev) * 100 : null,
                };
              });
            }
          }
        }
      }
    }
  }

  return {
    projectId,
    datasetId: ANALISIS_NUEVO_DATASET,
    location,
    fetchedAt: new Date().toISOString(),
    catalogStatus,
    factVentasStatus,
    integradaConNuevoStatus,
    catalogColumns,
    catalogProducts,
    factVentasRows,
    factVentasRawRows,
    integradaConNuevoRows,
    integradaConNuevoUsesStandardSchema,
    integradaConNuevoRawBreakdown,
    integradaConNuevoRawSummary,
  };
}
