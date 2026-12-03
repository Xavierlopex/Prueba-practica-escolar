import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Loader2,
  Maximize2,
  MessageSquare,
  Minimize2,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  BigQueryConfig,
  FilterState,
  NavSection,
} from '../types/bigquery';
import { ChatMarkdown } from './ChatMarkdown';
import { InlineChatChart, InlineChartPayload } from './InlineChatChart';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  charts?: InlineChartPayload[];
  toolsUsed?: string[];
  modelUsed?: string;
  error?: {
    code: string;
    message: string;
    details?: string;
  };
}

interface BiAssistantWidgetProps {
  accessToken: string | null;
  config: BigQueryConfig;
  filters: FilterState;
  activeSection: NavSection;
  onOpenConfig?: () => void;
  onSessionExpired?: () => void;
}

function getSuggestedQuestions(
  activeSection: NavSection,
  filters: FilterState
): string[] {
  const scopeNote =
    filters.system !== 'ALL' ? ` en ${filters.system}` : '';

  switch (activeSection) {
    case 'temporal':
      return [
        `¿Cómo ha evolucionado la facturación y el margen %${scopeNote}?`,
        '¿Qué periodo tuvo el mejor ticket medio?',
        'Compara la tendencia mensual entre ERP y SHOP',
      ];
    case 'fuentes':
      return [
        'Compara rentabilidad, pedidos y ticket medio entre ERP y SHOP',
        '¿Qué diferencias estructurales hay entre ERP y SHOP?',
        '¿Qué canales comerciales existen en ERP vs. SHOP?',
      ];
    case 'clientes':
      return [
        'Resumen agregado de clientes únicos, pedidos y ticket medio',
        '¿Qué canales y provincias concentran más clientes únicos?',
        'Compara la base de clientes entre ERP y SHOP',
      ];
    case 'productos':
      return [
        'Top 5 productos por facturación neta y margen %',
        'Consulta el catálogo SomosFruta de analisis_nuevo (ofertas y suscripción 5%)',
        '¿Qué productos tienen observaciones de calidad en dim_catalogo_somosfruta_nuevo?',
      ];
    case 'canales':
      return [
        'Desglose de facturación y margen por canal comercial',
        'Top provincias y países por margen bruto',
        '¿Cuánto peso tienen los registros sin región informada?',
      ];
    case 'calidad':
      return [
        'Resumen de incidencias de calidad de datos y excluidos KPI',
        'Estado real de analisis_nuevo y observaciones de calidad SomosFruta',
        'Distribución de registros por estado normalizado',
      ];
    case 'dashboard':
    default:
      return [
        `Dame el resumen ejecutivo de KPIs actuales${scopeNote}`,
        'Estado de analisis_nuevo (catálogo SomosFruta, fact_ventas y ventas_integradas_con_nuevo)',
        'Compara ERP vs. SHOP en margen % y ticket medio',
        'Top 5 productos por margen bruto y catálogo SomosFruta',
      ];
  }
}

interface ChatApiSuccess {
  reply: string;
  charts?: InlineChartPayload[];
  toolsUsed?: string[];
  modelUsed?: string;
}

interface ChatApiErrorBody {
  error?: {
    code?: string;
    message?: string;
    details?: string;
  };
}

export const BiAssistantWidget: React.FC<BiAssistantWidgetProps> = ({
  accessToken,
  config,
  filters,
  activeSection,
  onOpenConfig,
  onSessionExpired,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);

  const scrollEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isSending, isOpen]);

  const suggestedQuestions = useMemo(
    () => getSuggestedQuestions(activeSection, filters),
    [activeSection, filters]
  );

  const activeFilterSummary = useMemo(() => {
    const parts: string[] = [];
    parts.push(
      filters.validityMode === 'valid_only'
        ? 'Solo válidos KPI'
        : filters.validityMode === 'excluded_only'
          ? 'Solo excluidos'
          : 'Auditoría completa'
    );
    if (filters.system !== 'ALL') parts.push(filters.system);
    if (filters.dateFrom || filters.dateTo) {
      parts.push(`${filters.dateFrom || '…'} → ${filters.dateTo || '…'}`);
    }
    if (filters.channel !== 'ALL') parts.push(`Canal: ${filters.channel}`);
    return parts.join(' · ');
  }, [filters]);

  const sendMessage = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || isSending) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };

    if (!accessToken) {
      setMessages((prev) => [
        ...prev,
        userMsg,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          text: '',
          error: {
            code: 'MISSING_OAUTH_TOKEN',
            message:
              'La sesión OAuth de solo lectura no está activa. Vuelve a conectar con Google para consultar BigQuery.',
          },
        },
      ]);
      return;
    }

    const historyForApi = messages
      .filter((m) => !m.error && m.text.trim().length > 0)
      .slice(-10)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setIsSending(true);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          message: trimmed,
          history: historyForApi,
          config: {
            projectId: config.projectId,
            datasetId: config.datasetId,
            viewName: config.viewName,
            location: config.location,
          },
          filters,
          activeSection,
        }),
      });

      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      const rawBody = await response.text();

      if (!contentType.includes('application/json')) {
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            text: '',
            error: {
              code: 'NON_JSON_RESPONSE',
              message: `El servidor devolvió una respuesta no JSON (HTTP ${response.status}). Verifica que el backend Express está sirviendo /api/chat.`,
            },
          },
        ]);
        return;
      }

      let parsed: ChatApiSuccess & ChatApiErrorBody;
      try {
        parsed = JSON.parse(rawBody) as ChatApiSuccess & ChatApiErrorBody;
      } catch {
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            text: '',
            error: {
              code: 'INVALID_JSON_RESPONSE',
              message: 'La respuesta JSON del servidor /api/chat no pudo interpretarse.',
            },
          },
        ]);
        return;
      }

      if (!response.ok || parsed.error) {
        const code = parsed.error?.code || `HTTP_${response.status}`;
        const message =
          parsed.error?.message ||
          `Error HTTP ${response.status} al consultar el asistente analítico.`;
        const details = parsed.error?.details;
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            text: '',
            error: { code, message, details },
          },
        ]);
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: parsed.reply,
          charts: parsed.charts,
          toolsUsed: parsed.toolsUsed,
          modelUsed: parsed.modelUsed,
        },
      ]);
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'No se pudo completar la consulta con el servidor del asistente.';

      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          text: '',
          error: { code: 'NETWORK_ERROR', message },
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        aria-label="Abrir asistente analítico BI"
        className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2.5 px-4 py-3 rounded-full bg-[#2C4A3E] text-white border border-[#1F312A] shadow-lg hover:bg-[#233B31] transition-colors cursor-pointer"
      >
        <MessageSquare className="w-4 h-4 text-[#F2EFE9]" />
        <span className="text-xs font-semibold tracking-wide whitespace-nowrap">
          Asistente BI
        </span>
      </button>
    );
  }

  return (
    <aside
      aria-label="Asistente analítico Conservas del Andarax"
      className={`fixed bottom-4 right-4 z-50 flex flex-col bg-[#FAF9F5] border border-[#D5D1C7] rounded-xl shadow-2xl overflow-hidden transition-all duration-150 ${
        isExpanded
          ? 'w-[calc(100vw-2rem)] sm:w-[620px] h-[min(84vh,720px)]'
          : 'w-[calc(100vw-2rem)] sm:w-[420px] h-[min(78vh,560px)]'
      }`}
    >
      {/* Header */}
      <div className="bg-[#1F312A] text-white px-4 py-3 flex items-center justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <div className="text-xs font-semibold truncate">
            Analista BI · Conservas del Andarax
          </div>
          <div
            className="text-[11px] text-[#B8C4BC] truncate"
            title={activeFilterSummary}
          >
            {activeFilterSummary}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => setMessages([])}
              title="Limpiar historial de esta sesión"
              aria-label="Limpiar historial"
              className="p-1.5 rounded hover:bg-white/10 text-[#C8D2CC] hover:text-white cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsExpanded((v) => !v)}
            title={isExpanded ? 'Reducir panel' : 'Ampliar panel'}
            aria-label={isExpanded ? 'Reducir panel' : 'Ampliar panel'}
            className="hidden sm:inline-flex p-1.5 rounded hover:bg-white/10 text-[#C8D2CC] hover:text-white cursor-pointer"
          >
            {isExpanded ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            title="Cerrar asistente"
            aria-label="Cerrar asistente"
            className="p-1.5 rounded hover:bg-white/10 text-[#C8D2CC] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.length === 0 ? (
          <div className="space-y-3">
            <div className="bg-white border border-[#E2DFD5] rounded-lg p-3.5 space-y-1.5">
              <div className="text-xs font-semibold text-[#1A211D]">
                Consultas analíticas sobre BigQuery (nivel gratuito y sin datos personales)
              </div>
              <p className="text-[11px] text-[#545D57] leading-relaxed">
                Analiza los datos reales desde{' '}
                <span className="font-mono-tabular">
                  {config.datasetId}.{config.viewName}
                </span>{' '}
                y <span className="font-mono-tabular">analisis_nuevo</span> ({config.location})
                usando modelos gratuitos{' '}
                <span className="font-mono-tabular">Flash / Flash-Lite</span> sobre agregados
                controlados, sin SQL libre ni envío de datos personales.
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-[#545D57]">
                Preguntas sugeridas para esta vista:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {suggestedQuestions.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void sendMessage(q)}
                    disabled={isSending}
                    className="text-left px-2.5 py-1.5 rounded-md bg-white border border-[#D5D1C7] text-[11px] text-[#1A211D] hover:border-[#2C4A3E] hover:bg-[#F2EFE9] transition-colors cursor-pointer"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            if (msg.role === 'user') {
              return (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-lg bg-[#2C4A3E] text-white px-3.5 py-2 text-xs leading-relaxed">
                    {msg.text}
                  </div>
                </div>
              );
            }

            if (msg.error) {
              const errTitle =
                msg.error.code === 'GEMINI_FREE_TIER_QUOTA'
                  ? 'Cuota gratuita de Gemini alcanzada'
                  : msg.error.code === 'GEMINI_MODEL_TEMPORARILY_UNAVAILABLE'
                    ? 'Modelo gratuito temporalmente saturado'
                    : msg.error.code === 'NO_FREE_TIER_MODEL_AVAILABLE' ||
                        msg.error.code === 'GEMINI_FREE_TIER_UNAVAILABLE'
                      ? 'Sin modelo gratuito disponible en el entorno'
                      : msg.error.code === 'MISSING_GEMINI_API_KEY' ||
                          msg.error.code === 'GEMINI_AUTH_ERROR'
                        ? 'Clave o permiso de Gemini no disponible'
                        : msg.error.code === 'BIGQUERY_VIEW_NOT_FOUND'
                          ? 'Vista de BigQuery no encontrada (404)'
                          : msg.error.code === 'BIGQUERY_AUTH_ERROR' ||
                              msg.error.code === 'MISSING_OAUTH_TOKEN'
                            ? 'Sesión OAuth requerida o caducada'
                            : `No se pudo responder la consulta (${msg.error.code})`;

              return (
                <div
                  key={msg.id}
                  role="alert"
                  className="rounded-lg border border-[#B54D32]/35 bg-[#FDF7F5] p-3 space-y-2 text-xs"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-[#B54D32] shrink-0 mt-0.5" />
                    <div className="space-y-1 min-w-0">
                      <div className="font-semibold text-[#8C331D]">
                        {errTitle}{' '}
                        <span className="font-mono-tabular text-[10px] font-normal text-[#8C331D]/80">
                          [{msg.error.code}]
                        </span>
                      </div>
                      <p className="text-[#545D57] leading-relaxed break-words">
                        {msg.error.message}
                      </p>
                      {msg.error.details && (
                        <div className="mt-1 p-2 rounded bg-white/80 border border-[#B54D32]/20 font-mono-tabular text-[10px] text-[#545D57] break-all">
                          {msg.error.details}
                        </div>
                      )}
                    </div>
                  </div>
                  {(msg.error.code === 'BIGQUERY_VIEW_NOT_FOUND' && onOpenConfig) ||
                  ((msg.error.code === 'BIGQUERY_AUTH_ERROR' ||
                    msg.error.code === 'MISSING_OAUTH_TOKEN') &&
                    onSessionExpired) ? (
                    <div className="pl-6 flex flex-wrap gap-2">
                      {msg.error.code === 'BIGQUERY_VIEW_NOT_FOUND' && onOpenConfig && (
                        <button
                          type="button"
                          onClick={onOpenConfig}
                          className="px-2.5 py-1 rounded bg-white border border-[#D5D1C7] text-[11px] font-medium text-[#1A211D] hover:border-[#2C4A3E] cursor-pointer"
                        >
                          Configurar vista BigQuery
                        </button>
                      )}
                      {(msg.error.code === 'BIGQUERY_AUTH_ERROR' ||
                        msg.error.code === 'MISSING_OAUTH_TOKEN') &&
                        onSessionExpired && (
                          <button
                            type="button"
                            onClick={onSessionExpired}
                            className="px-2.5 py-1 rounded bg-[#2C4A3E] text-[11px] font-medium text-white hover:bg-[#233B31] cursor-pointer"
                          >
                            Reconectar Google
                          </button>
                        )}
                    </div>
                  ) : null}
                </div>
              );
            }

            return (
              <div key={msg.id} className="flex justify-start">
                <div className="max-w-[96%] w-full rounded-lg bg-white border border-[#E2DFD5] px-3.5 py-2.5 space-y-2">
                  <ChatMarkdown content={msg.text} />
                  {msg.charts && msg.charts.length > 0 && (
                    <div className="space-y-2 pt-1">
                      {msg.charts.map((ch) => (
                        <InlineChatChart key={ch.id} chart={ch} />
                      ))}
                    </div>
                  )}
                  {((msg.toolsUsed && msg.toolsUsed.length > 0) || msg.modelUsed) && (
                    <div className="pt-1.5 border-t border-[#ECE9E1] text-[10px] text-[#6B736E] font-mono-tabular">
                      {msg.modelUsed ? `Modelo gratuito: ${msg.modelUsed}` : ''}
                      {msg.modelUsed && msg.toolsUsed && msg.toolsUsed.length > 0 ? ' · ' : ''}
                      {msg.toolsUsed && msg.toolsUsed.length > 0
                        ? `Funciones: ${msg.toolsUsed.join(', ')}`
                        : ''}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}

        {isSending && (
          <div className="flex items-center gap-2 text-xs text-[#545D57] bg-white border border-[#E2DFD5] rounded-lg px-3.5 py-2.5">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2C4A3E]" />
            <span>Analizando agregados de BigQuery...</span>
          </div>
        )}

        <div ref={scrollEndRef} />
      </div>

      {/* Quick follow-up suggestions */}
      {messages.length > 0 && !isSending && (
        <div className="px-3 py-1.5 border-t border-[#ECE9E1] bg-[#F6F5F0] flex gap-1.5 overflow-x-auto shrink-0">
          {suggestedQuestions.slice(0, 2).map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => void sendMessage(q)}
              className="px-2 py-1 rounded bg-white border border-[#D5D1C7] text-[10px] text-[#545D57] hover:text-[#1A211D] hover:border-[#2C4A3E] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {q}
            </button>
          ))}
        </div>
      )}

      {/* Input Bar */}
      <form
        onSubmit={handleSubmit}
        className="p-3 bg-white border-t border-[#E2DFD5] flex items-center gap-2 shrink-0"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={isSending}
          placeholder="Pregunta sobre ventas, margen, productos o calidad..."
          className="flex-1 min-w-0 px-3 py-2 text-xs bg-[#FAF9F5] border border-[#D5D1C7] rounded-md focus:outline-none focus:border-[#2C4A3E] text-[#1A211D]"
        />
        <button
          type="submit"
          disabled={isSending || !input.trim()}
          aria-label="Enviar consulta"
          className="inline-flex items-center justify-center px-3 py-2 rounded-md bg-[#B54D32] text-white hover:bg-[#9B3E26] disabled:opacity-45 transition-colors cursor-pointer shrink-0"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>
    </aside>
  );
};
