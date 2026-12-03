import React, { useState } from 'react';
import { AlertCircle, Database, Lock, RefreshCw, ShieldCheck } from 'lucide-react';
import { BigQueryConfig, BigQueryErrorInfo } from '../types/bigquery';

interface ConnectionScreenProps {
  config: BigQueryConfig;
  onChangeConfig: (next: BigQueryConfig) => void;
  onSignIn: () => Promise<void>;
  isSigningIn: boolean;
  authError: string | null;
  bqError: BigQueryErrorInfo | null;
  userEmail: string | null;
  onRetryQuery?: () => void;
  onSwitchAccount?: () => Promise<void>;
}

export const ConnectionScreen: React.FC<ConnectionScreenProps> = ({
  config,
  onChangeConfig,
  onSignIn,
  isSigningIn,
  authError,
  bqError,
  userEmail,
  onRetryQuery,
  onSwitchAccount,
}) => {
  const [showAdvanced, setShowAdvanced] = useState(true);

  return (
    <div className="min-h-screen bg-[#F6F5F0] text-[#1A211D] flex flex-col justify-between p-6 md:p-10">
      <div className="max-w-3xl w-full mx-auto my-auto space-y-6">
        {/* Brand Header */}
        <div className="space-y-2">
          <div className="text-xs font-medium text-[#545D57] tracking-wide">
            Conservas del Andarax · Almería · Andalucía
          </div>
          <h1 className="font-display text-3xl md:text-4xl font-semibold tracking-tight text-[#1A211D]">
            Inteligencia Comercial sobre BigQuery
          </h1>
          <p className="text-sm md:text-base text-[#545D57] max-w-2xl leading-relaxed">
            Conexión directa en tiempo real y modo de solo lectura contra la vista lógica{' '}
            <span className="font-mono-tabular font-medium text-[#1A211D]">
              {config.projectId}.{config.datasetId}.{config.viewName}
            </span>{' '}
            en ubicación <span className="font-semibold text-[#2C4A3E]">{config.location}</span>.
          </p>
        </div>

        {/* Main Card */}
        <div className="bg-white border border-[#E2DFD5] rounded-xl p-6 md:p-8 space-y-6">
          {/* OAuth / Connection Action */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#ECE9E1]">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#1A211D]">
                <Lock className="w-4 h-4 text-[#2C4A3E]" />
                <span>Autenticación Google OAuth 2.0 (solo lectura)</span>
              </div>
              <p className="text-xs text-[#545D57]">
                {userEmail
                  ? `Sesión iniciada como ${userEmail}. Verifica los parámetros o reintenta la consulta.`
                  : 'Inicia sesión con tu cuenta de Google autorizada. No se solicitan ni almacenan claves privadas.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              {userEmail && onRetryQuery && !bqError?.isAuthError ? (
                <>
                  <button
                    type="button"
                    onClick={onRetryQuery}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-[#2C4A3E] text-white text-sm font-semibold hover:bg-[#233B31] transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                    Reintentar consulta
                  </button>
                  {onSwitchAccount && (
                    <button
                      type="button"
                      onClick={onSwitchAccount}
                      className="px-3.5 py-2.5 rounded-md border border-[#D5D1C7] text-xs font-medium text-[#545D57] hover:text-[#1A211D] hover:bg-[#FAF9F5] transition-colors cursor-pointer"
                    >
                      Cambiar cuenta
                    </button>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  onClick={onSignIn}
                  disabled={isSigningIn}
                  className="gsi-material-button"
                >
                  <div className="gsi-material-button-content-wrapper">
                    <div className="gsi-material-button-icon">
                      <svg
                        version="1.1"
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 48 48"
                        style={{ display: 'block' }}
                      >
                        <path
                          fill="#EA4335"
                          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                        />
                        <path
                          fill="#4285F4"
                          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                        />
                        <path
                          fill="#34A853"
                          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                        />
                      </svg>
                    </div>
                    <span className="gsi-material-button-contents">
                      {isSigningIn ? 'Conectando...' : 'Sign in with Google'}
                    </span>
                  </div>
                </button>
              )}
            </div>
          </div>

          {/* Auth or BigQuery Error Diagnostic */}
          {(authError || bqError) && (
            <div
              role="alert"
              className="rounded-lg border border-[#B54D32]/35 bg-[#FDF7F5] p-4 space-y-3"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 text-[#B54D32] shrink-0 mt-0.5" />
                <div className="space-y-1 min-w-0">
                  <div className="text-sm font-semibold text-[#8C331D]">
                    {bqError ? bqError.diagnosis : 'Error de autenticación OAuth'}
                  </div>
                  <p className="text-xs text-[#545D57] font-mono-tabular break-words">
                    {bqError
                      ? `Detalle técnico (${bqError.status}${bqError.code ? ` · ${bqError.code}` : ''}): ${bqError.message}`
                      : authError}
                  </p>
                </div>
              </div>
              {bqError && bqError.steps.length > 0 && (
                <ul className="list-disc list-inside text-xs text-[#3C443F] space-y-1 pl-7">
                  {bqError.steps.map((step, idx) => (
                    <li key={idx}>{step}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* BigQuery View Parameters */}
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="flex items-center gap-2 text-xs font-semibold text-[#2C4A3E] hover:underline cursor-pointer"
            >
              <Database className="w-3.5 h-3.5" />
              <span>
                Parámetros de la vista en BigQuery ({showAdvanced ? 'ocultar' : 'editar'})
              </span>
            </button>

            {showAdvanced && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                <div>
                  <label className="block text-[11px] font-medium text-[#545D57] mb-1">
                    Proyecto de trabajo
                  </label>
                  <input
                    type="text"
                    value={config.projectId}
                    onChange={(e) =>
                      onChangeConfig({ ...config, projectId: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs font-mono-tabular bg-[#FAF9F5] border border-[#D5D1C7] rounded-md focus:outline-none focus:border-[#2C4A3E]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#545D57] mb-1">
                    Dataset destino (EU)
                  </label>
                  <input
                    type="text"
                    value={config.datasetId}
                    onChange={(e) =>
                      onChangeConfig({ ...config, datasetId: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs font-mono-tabular bg-[#FAF9F5] border border-[#D5D1C7] rounded-md focus:outline-none focus:border-[#2C4A3E]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#545D57] mb-1">
                    Vista lógica
                  </label>
                  <input
                    type="text"
                    value={config.viewName}
                    onChange={(e) =>
                      onChangeConfig({ ...config, viewName: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs font-mono-tabular bg-[#FAF9F5] border border-[#D5D1C7] rounded-md focus:outline-none focus:border-[#2C4A3E]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#545D57] mb-1">
                    Ubicación
                  </label>
                  <input
                    type="text"
                    value={config.location}
                    onChange={(e) =>
                      onChangeConfig({ ...config, location: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs font-mono-tabular bg-[#FAF9F5] border border-[#D5D1C7] rounded-md focus:outline-none focus:border-[#2C4A3E]"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Sandbox & Read-Only Security Notice */}
          <div className="rounded-lg bg-[#FAF9F5] border border-[#E2DFD5] p-4 flex items-start gap-3">
            <ShieldCheck className="w-4 h-4 text-[#2C4A3E] shrink-0 mt-0.5" />
            <div className="text-xs text-[#545D57] space-y-1 leading-relaxed">
              <div className="font-semibold text-[#1A211D]">
                Aviso de entorno gratuito / BigQuery Sandbox y solo lectura
              </div>
              <p>
                Esta aplicación utiliza exclusivamente el alcance{' '}
                <span className="font-mono-tabular text-[#1A211D]">bigquery.readonly</span> en
                memoria, sin claves privadas ni creación de recursos de pago. En entornos gratuitos o
                BigQuery Sandbox aplican cuotas de consultas, límites de bytes escaneados, posible
                latencia en consultas directas sobre la vista lógica y dependencia estricta de los
                permisos de lectura de tu usuario en los datasets origen (
                <span className="font-mono-tabular">conservas-del-andarax-bi</span>).
              </p>
            </div>
          </div>
        </div>
      </div>

      <footer className="max-w-3xl w-full mx-auto pt-4 text-center text-[11px] text-[#6B736E]">
        Conservas del Andarax · Business Intelligence · Sin datos simulados ni fallback local
      </footer>
    </div>
  );
};
