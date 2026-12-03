import React from 'react';
import { AlertTriangle, Info, TrendingUp } from 'lucide-react';
import {
  ForecastHorizonMonths,
  ForecastResult,
} from '../utils/forecasting';
import {
  formatCurrency,
  formatInteger,
  formatPercent,
} from '../utils/format';

interface ForecastControlsBarProps {
  forecast: ForecastResult;
  onToggleEnabled: (enabled: boolean) => void;
  onChangeHorizon: (horizon: ForecastHorizonMonths) => void;
}

export const ForecastControlsBar: React.FC<ForecastControlsBarProps> = ({
  forecast,
  onToggleEnabled,
  onChangeHorizon,
}) => {
  const canEnable = forecast.viability3m.viable;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onToggleEnabled(!forecast.enabled)}
          disabled={!canEnable}
          aria-pressed={forecast.enabled && canEnable}
          title={
            canEnable
              ? 'Activar o desactivar previsiones estadísticas sobre el histórico filtrado'
              : forecast.viability3m.reasonIfBlocked ?? 'Histórico insuficiente'
          }
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            !canEnable
              ? 'bg-[#FAF9F5] border-[#E2DFD5] text-[#9EA6A1] cursor-not-allowed'
              : forecast.enabled
                ? 'bg-[#F5F3FF] border-[#7C3AED] text-[#5B21B6] cursor-pointer'
                : 'bg-white border-[#D5D1C7] text-[#545D57] hover:text-[#1A211D] hover:border-[#2C4A3E] cursor-pointer'
          }`}
        >
          <TrendingUp className="w-3.5 h-3.5" />
          <span>
            Previsión {forecast.enabled && canEnable ? 'activa' : 'inactiva'}
          </span>
        </button>

        {/* Selector de horizonte (3 o 6 meses) */}
        <div
          className="inline-flex rounded-md border border-[#D5D1C7] bg-[#FAF9F5] p-0.5"
          role="group"
          aria-label="Horizonte de previsión estadística"
        >
          {([3, 6] as ForecastHorizonMonths[]).map((h) => {
            const v = h === 3 ? forecast.viability3m : forecast.viability6m;
            const active = forecast.horizonMonths === h && v.viable && forecast.enabled;
            return (
              <button
                key={h}
                type="button"
                disabled={!v.viable}
                onClick={() => {
                  if (!forecast.enabled) onToggleEnabled(true);
                  onChangeHorizon(h);
                }}
                title={
                  v.viable
                    ? `Proyectar ${h} meses (${v.stepsRequired} periodos)`
                    : v.reasonIfBlocked ?? `Histórico insuficiente para ${h} meses`
                }
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  !v.viable
                    ? 'text-[#A8AFA9] cursor-not-allowed'
                    : active
                      ? 'bg-[#7C3AED] text-white cursor-pointer'
                      : 'text-[#545D57] hover:text-[#1A211D] cursor-pointer'
                }`}
              >
                {h} meses
              </button>
            );
          })}
        </div>
      </div>

      {/* Avisos de insuficiencia, periodo incompleto o huecos */}
      {!canEnable && (
        <div className="flex items-start gap-2 rounded-md border border-[#D9B98A] bg-[#FBF6EE] px-3 py-2 text-[11px] text-[#6E4D1B]">
          <AlertTriangle className="w-3.5 h-3.5 text-[#B57D29] shrink-0 mt-0.5" />
          <span>{forecast.viability3m.reasonIfBlocked}</span>
        </div>
      )}

      {canEnable && forecast.enabled && !forecast.viability6m.viable && (
        <div className="text-[11px] text-[#6B736E]">
          Horizonte de 6 meses bloqueado: {forecast.viability6m.reasonIfBlocked}
        </div>
      )}

      {(forecast.incompletePeriod.isIncomplete || forecast.gapCount > 0) && (
        <div className="flex items-start gap-2 rounded-md border border-[#E5CFA8] bg-[#FCF9F2] px-3 py-2 text-[11px] text-[#6E4D1B]">
          <AlertTriangle className="w-3.5 h-3.5 text-[#B57D29] shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            {forecast.incompletePeriod.isIncomplete && (
              <div>
                <strong className="font-semibold">Periodo incompleto detectado:</strong>{' '}
                {forecast.incompletePeriod.reason}{' '}
                {forecast.incompletePeriod.excludedFromFit &&
                  'Se ha excluido del ajuste estadístico para evitar sesgar la tendencia a la baja.'}
              </div>
            )}
            {forecast.gapCount > 0 && (
              <div>
                <strong className="font-semibold">Huecos en la serie:</strong> se han
                detectado {forecast.gapCount}{' '}
                {forecast.gapCount === 1 ? 'periodo intermedio sin registros' : 'periodos intermedios sin registros'}{' '}
                bajo los filtros actuales.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

interface ForecastMethodologyNoteProps {
  forecast: ForecastResult;
  mode: 'financial' | 'volume' | 'sources';
}

export const ForecastMethodologyNote: React.FC<ForecastMethodologyNoteProps> = ({
  forecast,
  mode,
}) => {
  if (!forecast.enabled || !forecast.isViableForRequested) {
    return null;
  }

  return (
    <div className="mt-3 pt-3 border-t border-[#ECE9E1] bg-[#FAF9F5]/70 rounded-md px-3.5 py-2.5 text-[11px] text-[#545D57] space-y-1.5">
      <div className="flex items-start gap-2">
        <Info className="w-3.5 h-3.5 text-[#7C3AED] shrink-0 mt-0.5" />
        <div className="space-y-1 min-w-0">
          <div>
            <strong className="font-semibold text-[#1A211D]">Método estadístico:</strong>{' '}
            {forecast.methodName} sobre{' '}
            <span className="font-mono-tabular font-semibold text-[#1A211D]">
              {forecast.completePeriodsCount}
            </span>{' '}
            periodos completos
            {forecast.incompletePeriod.excludedFromFit
              ? ' (excluyendo el periodo parcial en curso).'
              : '.'}{' '}
            {forecast.methodDescription}
          </div>

          {/* Evaluación retrospectiva de error */}
          <div>
            <strong className="font-semibold text-[#1A211D]">
              Evaluación retrospectiva (backtesting):
            </strong>{' '}
            {forecast.backtest.available ? (
              <span className="font-mono-tabular text-[#1A211D]">
                {mode === 'volume' ? (
                  <>
                    MAE Unidades: {formatInteger(forecast.backtest.maeUnidades)} · MAE
                    Pedidos: {formatInteger(forecast.backtest.maePedidos)} ({forecast.backtest.folds}{' '}
                    periodos validados)
                  </>
                ) : (
                  <>
                    MAE Facturación: {formatCurrency(forecast.backtest.maeFacturacion)} · RMSE:{' '}
                    {formatCurrency(forecast.backtest.rmseFacturacion)} · MAPE:{' '}
                    {forecast.backtest.mapeFacturacion !== null
                      ? formatPercent(forecast.backtest.mapeFacturacion)
                      : 'N/D (denominador cero en muestra)'}{' '}
                    ({forecast.backtest.folds} periodos validados)
                  </>
                )}
              </span>
            ) : (
              <span>{forecast.backtest.reasonIfUnavailable}</span>
            )}
          </div>

          {/* Banda de incertidumbre y límites */}
          <div>
            <strong className="font-semibold text-[#1A211D]">
              Incertidumbre y límites:
            </strong>{' '}
            {forecast.uncertaintyReason} {forecast.limitationsNote}
          </div>
        </div>
      </div>
    </div>
  );
};
