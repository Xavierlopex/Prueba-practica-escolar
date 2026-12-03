import { GoogleGenAI, Type } from '@google/genai';
import type { Content, FunctionDeclaration, Part } from '@google/genai';
import {
  ALLOWED_DIMENSIONS,
  ALLOWED_GRANULARITIES,
  ALLOWED_SORT_METRICS,
  BigQueryToolError,
  toolGetAnalisisNuevoStatus,
  toolGetDataQualitySummary,
  toolGetDimensionBreakdown,
  toolGetExecutiveKpis,
  toolGetProductRanking,
  toolGetSomosFrutaCatalog,
  toolGetSourceComparison,
  toolGetTimeEvolution,
} from './bigqueryTools.ts';
import type { BigQueryConfigInput, BiFilterInput } from './bigqueryTools.ts';

// Modelos compatibles con el nivel gratuito (Flash / Flash-Lite, sin facturación).
const FREE_TIER_GEMINI_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash',
  'gemini-flash-lite-latest',
  'gemini-flash-latest',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
] as const;

const MAX_TOOL_ROUNDS = 5;

export interface ChatHistoryTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface InlineChartSeriesItem {
  label: string;
  value: number;
  secondaryValue?: number;
  formattedValue?: string;
}

export interface InlineChartPayload {
  id: string;
  title: string;
  subtitle: string;
  type: 'bar' | 'line';
  valueFormat: 'currency' | 'integer' | 'percent';
  primaryLabel: string;
  secondaryLabel?: string;
  items: InlineChartSeriesItem[];
}

export interface ChatAgentInput {
  accessToken: string;
  message: string;
  history: ChatHistoryTurn[];
  config: BigQueryConfigInput;
  filters: BiFilterInput;
  activeSection: string;
}

export interface ChatAgentOutput {
  reply: string;
  charts: InlineChartPayload[];
  toolsUsed: string[];
  modelUsed: string;
}

export class AgentHttpError extends Error {
  status: number;
  code: string;
  details?: string;

  constructor(status: number, code: string, message: string, details?: string) {
    super(message);
    this.name = 'AgentHttpError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const compactCurrencyFormatter = new Intl.NumberFormat('es-ES', {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 0,
});

const decimalFormatter = new Intl.NumberFormat('es-ES', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatCurrencyCompactServer(value: number): string {
  if (!Number.isFinite(value)) return 'N/D';
  if (Math.abs(value) >= 1_000_000) {
    return `${decimalFormatter.format(value / 1_000_000)} M €`;
  }
  if (Math.abs(value) >= 10_000) {
    return `${decimalFormatter.format(value / 1_000)} k €`;
  }
  return compactCurrencyFormatter.format(value);
}

const BI_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'get_executive_kpis',
    description:
      'Obtiene los KPIs ejecutivos globales agregados de BigQuery (registros, pedidos únicos, clientes únicos agregados, unidades, facturación neta, coste total, margen bruto, margen porcentual y ticket medio) respetando los filtros activos del dashboard.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        system: {
          type: Type.STRING,
          description:
            'Opcional: sobrescribe el filtro de origen ("ALL", "ERP" o "SHOP") para comparar un sistema concreto.',
          enum: ['ALL', 'ERP', 'SHOP'],
        },
      },
    },
  },
  {
    name: 'get_time_evolution',
    description:
      'Obtiene la serie temporal agregada de ventas, pedidos, margen y ticket medio agrupada por día, semana o mes, opcionalmente dividida por origen ERP vs SHOP.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        granularity: {
          type: Type.STRING,
          description: 'Granularidad temporal: "day", "week" o "month".',
          enum: [...ALLOWED_GRANULARITIES],
        },
        splitBySource: {
          type: Type.BOOLEAN,
          description: 'Si es true, separa cada periodo entre ERP y SHOP.',
        },
        limit: {
          type: Type.INTEGER,
          description: 'Número máximo de periodos a devolver (1 a 60).',
        },
      },
    },
  },
  {
    name: 'get_source_comparison',
    description:
      'Compara de forma agregada los sistemas ERP vs SHOP (pedidos únicos, clientes únicos agregados, unidades, facturación neta, coste total, margen bruto, margen %, ticket medio y cuota de facturación).',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'get_dimension_breakdown',
    description:
      'Desglosa los KPIs agregados por una dimensión permitida: canal_comercial, pais, region_provincia, estado_origen_normalizado u origen_sistema (incluyendo explícitamente "Sin especificar (NULL)").',
    parameters: {
      type: Type.OBJECT,
      properties: {
        dimension: {
          type: Type.STRING,
          description: 'Dimensión de agrupación permitida.',
          enum: [...ALLOWED_DIMENSIONS],
        },
        orderBy: {
          type: Type.STRING,
          description: 'Métrica de ordenación descendente.',
          enum: [...ALLOWED_SORT_METRICS],
        },
        limit: {
          type: Type.INTEGER,
          description: 'Número máximo de categorías (1 a 30).',
        },
      },
      required: ['dimension'],
    },
  },
  {
    name: 'get_product_ranking',
    description:
      'Devuelve el ranking agregado de productos (código común/origen, nombre, origen_sistema, unidades, precio unitario medio, coste unitario medio, facturación neta, margen bruto y margen %).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        orderBy: {
          type: Type.STRING,
          description: 'Métrica de ordenación.',
          enum: [...ALLOWED_SORT_METRICS],
        },
        direction: {
          type: Type.STRING,
          description: '"desc" para top mejores o "asc" para menor valor.',
          enum: ['desc', 'asc'],
        },
        limit: {
          type: Type.INTEGER,
          description: 'Número máximo de productos (1 a 25).',
        },
      },
    },
  },
  {
    name: 'get_data_quality_summary',
    description:
      'Devuelve el resumen de auditoría y calidad de datos de la vista (registros válidos KPI vs excluidos, pruebas, anulados, duplicados, fechas o importes inválidos, nulos geográficos/canal y distribución por estado normalizado).',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'get_analisis_nuevo_status',
    description:
      'Consulta en ubicación EU el estado real, conteo de registros y agregados (sin PII) de los recursos del nuevo dataset analisis_nuevo: dim_catalogo_somosfruta_nuevo, fact_ventas_somosfruta_nuevo y la vista ventas_integradas_con_nuevo.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'get_somosfruta_catalog',
    description:
      'Lee las referencias reales del catálogo dim_catalogo_somosfruta_nuevo (precios base, ofertas, suscripción 5%, disponibilidad y observaciones de calidad) con filtros opcionales.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        onlyWithOffer: {
          type: Type.BOOLEAN,
          description: 'Si es true, filtra solo productos con oferta activa o precio de oferta.',
        },
        onlyWithSub5: {
          type: Type.BOOLEAN,
          description: 'Si es true, filtra solo productos con suscripción 5%.',
        },
        onlyAvailable: {
          type: Type.BOOLEAN,
          description: 'Si es true, filtra solo productos disponibles.',
        },
        onlyWithQualityObs: {
          type: Type.BOOLEAN,
          description: 'Si es true, filtra solo productos que tengan observaciones de calidad.',
        },
        search: {
          type: Type.STRING,
          description: 'Texto de búsqueda opcional sobre código, nombre u observaciones del catálogo.',
        },
      },
    },
  },
];

function buildSystemInstruction(
  config: BigQueryConfigInput,
  filters: BiFilterInput,
  activeSection: string
): string {
  return `Eres el Analista BI senior de Conservas del Andarax (Almería, Andalucía), conectado a la vista lógica BigQuery \`${config.projectId}.${config.datasetId}.${config.viewName}\` y al nuevo dataset \`${config.projectId}.analisis_nuevo\` (dim_catalogo_somosfruta_nuevo, fact_ventas_somosfruta_nuevo y ventas_integradas_con_nuevo) en ubicación ${config.location} mediante sesión OAuth de solo lectura.

REGLAS ESTRICTAS DE SEGURIDAD, PRIVACIDAD Y VERACIDAD:
1. NUNCA inventes, estimes ni extrapoles cifras. Todas las cifras numéricas deben provenir exclusivamente de los resultados devueltos por tus herramientas en esta conversación. Si fact_ventas_somosfruta_nuevo tiene 0 filas, indícalo textualmente como "0 registros de venta cargados (sin datos inventados)". Si una herramienta devuelve null o vacío, indícalo claramente como "N/D" o "Sin datos disponibles".
2. CERO PII (datos personales): Nunca solicites ni muestres nombres de clientes individuales, correos electrónicos ni IDs individuales de clientes o pedidos. Solo trabajas con agregados, recuentos únicos y atributos públicos de catálogo.
3. NUNCA generes ni sugieras consultas SQL arbitrarias para ejecutar. Usa únicamente las 8 herramientas parametrizadas proporcionadas.
4. Respeta las reglas de negocio de Conservas del Andarax:
   - Los KPIs de pedidos únicos y clientes únicos usan clave compuesta (origen_sistema, id) sin fusionar claves ERP y SHOP.
   - El margen porcentual es agregado: ((facturación neta - coste total) / facturación neta) * 100 (N/D si facturación <= 0).
   - Los valores nulos en dimensiones aparecen explícitamente como "Sin especificar (NULL)".
5. Responde siempre en español claro, conciso y ejecutivo, con formato de moneda en EUR (€) y porcentajes con 2 decimales cuando aplique. Usa tablas Markdown compactas cuando compares categorías o productos.

CONTEXTO ACTIVO DEL DASHBOARD:
- Sección visible por el usuario: ${activeSection}
- Filtros activos aplicados automáticamente en las consultas:
  * Validez KPI: ${filters.validityMode}
  * Origen sistema: ${filters.system}
  * Fechas: ${filters.dateFrom || 'Sin límite inferior'} a ${filters.dateTo || 'Sin límite superior'}
  * Granularidad: ${filters.granularity}
  * Canal: ${filters.channel}
  * País: ${filters.country}
  * Región/Provincia: ${filters.region}
  * Estado: ${filters.status}
  * Búsqueda activa: ${filters.search || 'Ninguna'}`;
}

function buildChartFromToolResult(
  toolName: string,
  args: Record<string, unknown>,
  result: unknown
): InlineChartPayload | null {
  if (!result || typeof result !== 'object') return null;

  if (toolName === 'get_time_evolution') {
    const r = result as {
      granularidad?: string;
      desglose_por_fuente?: boolean;
      series?: Array<Record<string, unknown>>;
    };
    if (!r.series || r.series.length < 2 || r.desglose_por_fuente) return null;
    const gran = r.granularidad ?? 'month';
    return {
      id: `chart-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: 'Evolución de facturación neta',
      subtitle: `Granularidad: ${gran === 'day' ? 'Día' : gran === 'week' ? 'Semana' : 'Mes'}`,
      type: 'line',
      valueFormat: 'currency',
      primaryLabel: 'Facturación (€)',
      items: r.series.slice(-18).map((row) => {
        const val = Number(row.facturacion_neta ?? 0);
        return {
          label: String(row.periodo ?? ''),
          value: Number(val.toFixed(2)),
          formattedValue: formatCurrencyCompactServer(val),
        };
      }),
    };
  }

  if (toolName === 'get_source_comparison') {
    const r = result as { fuentes?: Array<Record<string, unknown>> };
    if (!r.fuentes || r.fuentes.length === 0) return null;
    return {
      id: `chart-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: 'Facturación neta por sistema origen',
      subtitle: 'ERP vs. SHOP',
      type: 'bar',
      valueFormat: 'currency',
      primaryLabel: 'Facturación (€)',
      items: r.fuentes.map((row) => {
        const val = Number(row.facturacion_neta ?? 0);
        return {
          label: String(row.origen_sistema ?? ''),
          value: Number(val.toFixed(2)),
          formattedValue: formatCurrencyCompactServer(val),
        };
      }),
    };
  }

  if (toolName === 'get_dimension_breakdown') {
    const r = result as { dimension?: string; filas?: Array<Record<string, unknown>> };
    if (!r.filas || r.filas.length < 2) return null;
    const items = r.filas.slice(0, 6).map((row) => {
      const val = Number(row.facturacion_neta ?? 0);
      return {
        label: String(row.categoria ?? ''),
        value: Number(val.toFixed(2)),
        formattedValue: formatCurrencyCompactServer(val),
      };
    });
    return {
      id: `chart-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: `Desglose por ${String(args.dimension ?? r.dimension ?? 'dimensión')}`,
      subtitle: `Top ${items.length} categorías`,
      type: 'bar',
      valueFormat: 'currency',
      primaryLabel: 'Facturación (€)',
      items,
    };
  }

  if (toolName === 'get_product_ranking') {
    const r = result as { direccion?: string; productos?: Array<Record<string, unknown>> };
    if (!r.productos || r.productos.length < 2) return null;
    const items = r.productos.slice(0, 6).map((row) => {
      const val = Number(row.facturacion_neta ?? 0);
      return {
        label: String(row.nombre_producto ?? row.codigo_producto ?? ''),
        value: Number(val.toFixed(2)),
        formattedValue: formatCurrencyCompactServer(val),
      };
    });
    return {
      id: `chart-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title:
        r.direccion === 'asc'
          ? 'Productos con menor volumen'
          : 'Ranking principal de productos',
      subtitle: `Top ${items.length}`,
      type: 'bar',
      valueFormat: 'currency',
      primaryLabel: 'Facturación (€)',
      items,
    };
  }

  return null;
}

function extractRawGeminiDetails(err: unknown): {
  statusNum: number;
  apiStatus: string;
  rawMessage: string;
} {
  const raw = err instanceof Error ? err.message : String(err);
  let statusNum =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : NaN;
  let apiStatus = '';
  let rawMessage = raw;

  const jsonStart = raw.indexOf('{');
  if (jsonStart >= 0) {
    try {
      const parsed = JSON.parse(raw.slice(jsonStart)) as {
        error?: { code?: number; status?: string; message?: string };
      };
      if (parsed?.error) {
        if (typeof parsed.error.code === 'number') statusNum = parsed.error.code;
        if (parsed.error.status) apiStatus = parsed.error.status;
        if (parsed.error.message) rawMessage = parsed.error.message;
      }
    } catch {
      // Keep raw error string
    }
  }

  return {
    statusNum: Number.isFinite(statusNum) ? statusNum : 0,
    apiStatus,
    rawMessage,
  };
}

function classifyGeminiError(err: unknown): {
  status: number;
  code: string;
  message: string;
  rawDetail: string;
  shouldTryFallbackModel: boolean;
} {
  const { statusNum, apiStatus, rawMessage } = extractRawGeminiDetails(err);
  const lower = `${apiStatus} ${rawMessage}`.toLowerCase();
  const detailPrefix = `${statusNum ? `HTTP ${statusNum}` : 'ERR'}${apiStatus ? ` ${apiStatus}` : ''}: ${rawMessage}`;

  if (
    statusNum === 429 ||
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit')
  ) {
    return {
      status: 429,
      code: 'GEMINI_FREE_TIER_QUOTA',
      message: `Se ha alcanzado temporalmente la cuota gratuita de Gemini (${detailPrefix}).`,
      rawDetail: detailPrefix,
      shouldTryFallbackModel: true,
    };
  }

  if (
    statusNum === 503 ||
    statusNum === 500 ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('try again later')
  ) {
    return {
      status: 503,
      code: 'GEMINI_MODEL_TEMPORARILY_UNAVAILABLE',
      message: `El modelo gratuito está temporalmente saturado (${detailPrefix}).`,
      rawDetail: detailPrefix,
      shouldTryFallbackModel: true,
    };
  }

  if (
    statusNum === 404 ||
    lower.includes('not found') ||
    lower.includes('not_found') ||
    lower.includes('no longer available') ||
    lower.includes('is not supported') ||
    lower.includes('permission_denied') ||
    lower.includes('billing') ||
    lower.includes('paid')
  ) {
    return {
      status: 503,
      code: 'NO_FREE_TIER_MODEL_AVAILABLE',
      message: `El modelo solicitado no está disponible para este entorno (${detailPrefix}).`,
      rawDetail: detailPrefix,
      shouldTryFallbackModel: true,
    };
  }

  if (
    statusNum === 401 ||
    statusNum === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key')
  ) {
    return {
      status: 401,
      code: 'GEMINI_AUTH_ERROR',
      message: `Clave de Gemini rechazada (${detailPrefix}). Verifica GEMINI_API_KEY en Settings > Secrets.`,
      rawDetail: detailPrefix,
      shouldTryFallbackModel: false,
    };
  }

  return {
    status: 502,
    code: 'GEMINI_ERROR',
    message: `Error de Gemini (${detailPrefix}).`,
    rawDetail: detailPrefix,
    shouldTryFallbackModel: false,
  };
}

async function runWithModel(
  ai: GoogleGenAI,
  modelName: string,
  input: ChatAgentInput,
  toolCache: Map<string, unknown>
): Promise<ChatAgentOutput> {
  const contents: Content[] = [
    ...input.history
      .filter((h) => h.text && h.text.trim().length > 0)
      .slice(-10)
      .map((h) => ({
        role: h.role === 'assistant' ? ('model' as const) : ('user' as const),
        parts: [{ text: h.text }],
      })),
    {
      role: 'user',
      parts: [{ text: input.message }],
    },
  ];

  const toolsUsed = new Set<string>();
  const charts: InlineChartPayload[] = [];
  const systemInstruction = buildSystemInstruction(
    input.config,
    input.filters,
    input.activeSection
  );

  for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
    const response = await ai.models.generateContent({
      model: modelName,
      contents,
      config: {
        systemInstruction,
        tools: [{ functionDeclarations: BI_TOOL_DECLARATIONS }],
      },
    });

    const functionCalls = response.functionCalls;
    if (!functionCalls || functionCalls.length === 0) {
      const replyText =
        response.text?.trim() ||
        'No se recibió una respuesta textual del asistente para esa consulta.';
      return {
        reply: replyText,
        charts: charts.slice(0, 2),
        toolsUsed: Array.from(toolsUsed),
        modelUsed: modelName,
      };
    }

    const modelContent = response.candidates?.[0]?.content;
    if (modelContent) {
      contents.push(modelContent);
    }

    const functionResponseParts: Part[] = [];

    for (const call of functionCalls) {
      const toolName = call.name ?? '';
      const args = (call.args ?? {}) as Record<string, unknown>;
      const cacheKey = `${toolName}:${JSON.stringify(args)}`;

      toolsUsed.add(toolName);

      let toolOutput: unknown;
      if (toolCache.has(cacheKey)) {
        toolOutput = toolCache.get(cacheKey);
      } else {
        switch (toolName) {
          case 'get_executive_kpis':
            toolOutput = await toolGetExecutiveKpis(
              input.accessToken,
              input.config,
              input.filters,
              args as { system?: string }
            );
            break;
          case 'get_time_evolution':
            toolOutput = await toolGetTimeEvolution(
              input.accessToken,
              input.config,
              input.filters,
              args as { granularity?: string; splitBySource?: boolean; limit?: number }
            );
            break;
          case 'get_source_comparison':
            toolOutput = await toolGetSourceComparison(
              input.accessToken,
              input.config,
              input.filters
            );
            break;
          case 'get_dimension_breakdown':
            toolOutput = await toolGetDimensionBreakdown(
              input.accessToken,
              input.config,
              input.filters,
              args as { dimension?: string; orderBy?: string; limit?: number }
            );
            break;
          case 'get_product_ranking':
            toolOutput = await toolGetProductRanking(
              input.accessToken,
              input.config,
              input.filters,
              args as { orderBy?: string; direction?: string; limit?: number }
            );
            break;
          case 'get_data_quality_summary':
            toolOutput = await toolGetDataQualitySummary(
              input.accessToken,
              input.config,
              input.filters
            );
            break;
          case 'get_analisis_nuevo_status':
            toolOutput = await toolGetAnalisisNuevoStatus(
              input.accessToken,
              input.config,
              input.filters
            );
            break;
          case 'get_somosfruta_catalog':
            toolOutput = await toolGetSomosFrutaCatalog(
              input.accessToken,
              input.config,
              args as {
                onlyWithOffer?: boolean;
                onlyWithSub5?: boolean;
                onlyAvailable?: boolean;
                onlyWithQualityObs?: boolean;
                search?: string;
              }
            );
            break;
          default:
            toolOutput = { error: `Herramienta no permitida: ${toolName}` };
        }
        toolCache.set(cacheKey, toolOutput);
      }

      const chart = buildChartFromToolResult(toolName, args, toolOutput);
      if (chart && charts.length < 2) {
        charts.push(chart);
      }

      functionResponseParts.push({
        functionResponse: {
          name: toolName,
          response: { result: toolOutput },
        },
      });
    }

    contents.push({
      role: 'user',
      parts: functionResponseParts,
    });
  }

  return {
    reply:
      'Se alcanzó el límite de iteraciones de herramientas para esta pregunta. Intenta formularla de manera más específica.',
    charts: charts.slice(0, 2),
    toolsUsed: Array.from(toolsUsed),
    modelUsed: modelName,
  };
}

export async function runBiChatAgent(input: ChatAgentInput): Promise<ChatAgentOutput> {
  const apiKey = (
    process.env.GEMINI_API_KEY ||
    process.env.VITE_GEMINI_API_KEY ||
    process.env.API_KEY ||
    ''
  ).trim();
  if (!apiKey) {
    throw new AgentHttpError(
      503,
      'MISSING_GEMINI_API_KEY',
      'Falta configurar GEMINI_API_KEY en el servidor (panel Settings > Secrets de AI Studio).'
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const toolCache = new Map<string, unknown>();
  const attemptDiagnostics: string[] = [];
  let lastClassified: ReturnType<typeof classifyGeminiError> | null = null;

  for (const modelName of FREE_TIER_GEMINI_MODELS) {
    try {
      return await runWithModel(ai, modelName, input, toolCache);
    } catch (err: unknown) {
      if (err instanceof BigQueryToolError) {
        throw new AgentHttpError(err.status, err.code, err.message, err.details);
      }
      const classified = classifyGeminiError(err);
      lastClassified = classified;
      attemptDiagnostics.push(`${modelName} -> ${classified.rawDetail}`);
      if (!classified.shouldTryFallbackModel) {
        throw new AgentHttpError(
          classified.status,
          classified.code,
          classified.message,
          attemptDiagnostics.join(' | ')
        );
      }
    }
  }

  const combinedDetails = attemptDiagnostics.join(' | ');

  if (lastClassified?.code === 'GEMINI_FREE_TIER_QUOTA') {
    throw new AgentHttpError(
      429,
      'GEMINI_FREE_TIER_QUOTA',
      lastClassified.message,
      combinedDetails
    );
  }

  throw new AgentHttpError(
    503,
    lastClassified?.code ?? 'NO_FREE_TIER_MODEL_AVAILABLE',
    lastClassified?.message ??
      'Ninguno de los modelos gratuitos Flash / Flash-Lite pudo responder en este momento.',
    combinedDetails
  );
}
