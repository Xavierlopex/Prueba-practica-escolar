import { Granularity, VentaIntegradaRow } from '../types/bigquery';
import { computeTimeSeries, TimeSeriesPoint } from './analytics';

export type ForecastHorizonMonths = 3 | 6;

export type ForecastMethodId =
  | 'ses'
  | 'linear_ols'
  | 'holt_damped';

export interface ForecastPoint {
  periodKey: string;
  periodLabel: string;
  stepIndex: number; // 1..H after last historical period (0 if bridging partial last period)
  isPartialBridge?: boolean;
  facturacionNeta: number;
  facturacionLower: number | null;
  facturacionUpper: number | null;
  costeTotal: number;
  margenBruto: number;
  margenPorcentual: number | null;
  unidades: number;
  unidadesLower: number | null;
  unidadesUpper: number | null;
  pedidosUnicos: number;
  erpFacturacion: number;
  erpLower: number | null;
  erpUpper: number | null;
  shopFacturacion: number;
  shopLower: number | null;
  shopUpper: number | null;
}

export interface BacktestMetrics {
  available: boolean;
  reasonIfUnavailable: string | null;
  folds: number;
  maeFacturacion: number | null;
  rmseFacturacion: number | null;
  mapeFacturacion: number | null;
  maeUnidades: number | null;
  maePedidos: number | null;
}

export interface IncompletePeriodInfo {
  isIncomplete: boolean;
  periodKey: string | null;
  periodLabel: string | null;
  reason: string | null;
  excludedFromFit: boolean;
  latestOperationDate: string | null;
  latestUpdatedDate: string | null;
}

export interface HorizonViability {
  horizonMonths: ForecastHorizonMonths;
  stepsRequired: number;
  minCompletePeriods: number;
  viable: boolean;
  reasonIfBlocked: string | null;
}

export interface ForecastResult {
  enabled: boolean;
  granularity: Granularity;
  horizonMonths: ForecastHorizonMonths;
  stepsProjected: number;
  methodId: ForecastMethodId | null;
  methodName: string;
  methodDescription: string;
  completePeriodsCount: number;
  totalValidPeriodsCount: number;
  gapCount: number;
  incompletePeriod: IncompletePeriodInfo;
  viability3m: HorizonViability;
  viability6m: HorizonViability;
  isViableForRequested: boolean;
  hasUncertaintyBand: boolean;
  uncertaintyReason: string;
  backtest: BacktestMetrics;
  points: ForecastPoint[]; // future points after last historical point
  partialPeriodReference: ForecastPoint | null; // optional full-period expectation when last period is incomplete
  trainingLastPeriodKey: string | null;
  limitationsNote: string;
}

const monthLabelFormatter = new Intl.DateTimeFormat('es-ES', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

function parseIsoDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function toIsoDate(dt: Date): string {
  return dt.toISOString().slice(0, 10);
}

function getLastDayOfMonth(year: number, month1Based: number): string {
  const dt = new Date(Date.UTC(year, month1Based, 0));
  return toIsoDate(dt);
}

function addMonthsKey(monthKey: string, offset: number): { key: string; label: string } {
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + offset, 1));
  const nextY = dt.getUTCFullYear();
  const nextM = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const rawLabel = monthLabelFormatter.format(dt);
  const label = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1);
  return { key: `${nextY}-${nextM}`, label };
}

function addDaysKey(dateKey: string, offsetDays: number, prefix = ''): { key: string; label: string } {
  const dt = parseIsoDate(dateKey);
  dt.setUTCDate(dt.getUTCDate() + offsetDays);
  const key = toIsoDate(dt);
  const [y, m, d] = key.split('-');
  return { key, label: `${prefix}${d}/${m}/${y}` };
}

function nextPeriodStep(periodKey: string, granularity: Granularity, offset: number): {
  key: string;
  label: string;
} {
  if (granularity === 'month') {
    return addMonthsKey(periodKey, offset);
  }
  if (granularity === 'week') {
    return addDaysKey(periodKey, offset * 7, 'Sem. ');
  }
  return addDaysKey(periodKey, offset);
}

function countCalendarGaps(periodKeys: string[], granularity: Granularity): number {
  if (periodKeys.length < 2) return 0;
  let gaps = 0;
  for (let i = 1; i < periodKeys.length; i += 1) {
    const prev = periodKeys[i - 1];
    const curr = periodKeys[i];
    if (granularity === 'month') {
      const [py, pm] = prev.split('-').map(Number);
      const [cy, cm] = curr.split('-').map(Number);
      const diff = (cy - py) * 12 + (cm - pm);
      if (diff > 1) gaps += diff - 1;
    } else if (granularity === 'week') {
      const diffDays = Math.round(
        (parseIsoDate(curr).getTime() - parseIsoDate(prev).getTime()) / 86_400_000
      );
      const stepDiff = Math.round(diffDays / 7);
      if (stepDiff > 1) gaps += stepDiff - 1;
    } else {
      const diffDays = Math.round(
        (parseIsoDate(curr).getTime() - parseIsoDate(prev).getTime()) / 86_400_000
      );
      if (diffDays > 1) gaps += diffDays - 1;
    }
  }
  return gaps;
}

function getPeriodBounds(
  periodKey: string,
  granularity: Granularity
): { start: string; end: string } {
  if (granularity === 'month') {
    const [y, m] = periodKey.split('-').map(Number);
    return {
      start: `${periodKey}-01`,
      end: getLastDayOfMonth(y, m),
    };
  }
  if (granularity === 'week') {
    const endDt = parseIsoDate(periodKey);
    endDt.setUTCDate(endDt.getUTCDate() + 6);
    return {
      start: periodKey,
      end: toIsoDate(endDt),
    };
  }
  return { start: periodKey, end: periodKey };
}

function detectIncompleteLastPeriod(
  validSeries: TimeSeriesPoint[],
  rows: VentaIntegradaRow[],
  granularity: Granularity
): IncompletePeriodInfo {
  if (validSeries.length === 0) {
    return {
      isIncomplete: false,
      periodKey: null,
      periodLabel: null,
      reason: null,
      excludedFromFit: false,
      latestOperationDate: null,
      latestUpdatedDate: null,
    };
  }

  const last = validSeries[validSeries.length - 1];
  const bounds = getPeriodBounds(last.periodKey, granularity);

  let latestOpDate = '';
  let latestUpdatedDate = '';
  for (const r of rows) {
    if (r.fecha_operacion && /^\d{4}-\d{2}-\d{2}$/.test(r.fecha_operacion)) {
      if (!latestOpDate || r.fecha_operacion > latestOpDate) {
        latestOpDate = r.fecha_operacion;
      }
    }
    if (r.fecha_actualizacion_origen) {
      const dStr = r.fecha_actualizacion_origen.slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(dStr)) {
        if (!latestUpdatedDate || dStr > latestUpdatedDate) {
          latestUpdatedDate = dStr;
        }
      }
    }
  }

  const todayStr = toIsoDate(new Date());
  const daysToPeriodEndFromToday = Math.round(
    (parseIsoDate(bounds.end).getTime() - parseIsoDate(todayStr).getTime()) / 86_400_000
  );
  const daysMissingAtEnd = latestOpDate
    ? Math.round(
        (parseIsoDate(bounds.end).getTime() - parseIsoDate(latestOpDate).getTime()) /
          86_400_000
      )
    : 0;

  let isIncomplete = false;
  let reason: string | null = null;

  const isSnapshotBeforePeriodEnd = Boolean(
    latestUpdatedDate &&
      latestUpdatedDate >= bounds.start &&
      latestUpdatedDate < bounds.end
  );

  if (granularity === 'month') {
    if (todayStr >= bounds.start && todayStr <= bounds.end) {
      isIncomplete = true;
      reason = `El mes en curso (${last.periodLabel}) aún no ha cerrado (fecha actual ${todayStr}).`;
    } else if (
      isSnapshotBeforePeriodEnd &&
      latestOpDate &&
      latestOpDate >= bounds.start &&
      daysMissingAtEnd >= 3
    ) {
      isIncomplete = true;
      reason = `El último mes (${last.periodLabel}) solo contiene operaciones hasta ${latestOpDate} (corte de actualización ${latestUpdatedDate}, cierre de mes ${bounds.end}).`;
    }
  } else if (granularity === 'week') {
    if (todayStr >= bounds.start && todayStr <= bounds.end) {
      isIncomplete = true;
      reason = `La semana en curso (${last.periodLabel}) aún no ha cerrado (cierre domingo ${bounds.end}).`;
    } else if (
      isSnapshotBeforePeriodEnd &&
      latestOpDate &&
      latestOpDate >= bounds.start &&
      daysMissingAtEnd >= 2
    ) {
      isIncomplete = true;
      reason = `La última semana (${last.periodLabel}) solo registra datos hasta ${latestOpDate}.`;
    }
  } else {
    // granularidad diaria
    if (daysToPeriodEndFromToday >= 0 && todayStr === bounds.end) {
      isIncomplete = true;
      reason = `El día en curso (${last.periodLabel}) puede seguir recibiendo operaciones.`;
    }
  }

  return {
    isIncomplete,
    periodKey: last.periodKey,
    periodLabel: last.periodLabel,
    reason,
    excludedFromFit: isIncomplete && validSeries.length >= 2,
    latestOperationDate: latestOpDate || null,
    latestUpdatedDate: latestUpdatedDate || null,
  };
}

function getHorizonRequirements(
  granularity: Granularity,
  horizonMonths: ForecastHorizonMonths
): { stepsRequired: number; minCompletePeriods: number; unitLabel: string } {
  if (granularity === 'month') {
    return {
      stepsRequired: horizonMonths,
      minCompletePeriods: horizonMonths === 3 ? 4 : 8,
      unitLabel: 'meses completos',
    };
  }
  if (granularity === 'week') {
    return {
      stepsRequired: horizonMonths === 3 ? 13 : 26,
      minCompletePeriods: horizonMonths === 3 ? 8 : 16,
      unitLabel: 'semanas completas',
    };
  }
  return {
    stepsRequired: horizonMonths === 3 ? 90 : 180,
    minCompletePeriods: horizonMonths === 3 ? 30 : 60,
    unitLabel: 'días completos',
  };
}

function evaluateViability(
  completeCount: number,
  granularity: Granularity,
  horizonMonths: ForecastHorizonMonths,
  hasNonZeroSignal: boolean
): HorizonViability {
  const req = getHorizonRequirements(granularity, horizonMonths);
  if (completeCount === 0 || !hasNonZeroSignal) {
    return {
      horizonMonths,
      stepsRequired: req.stepsRequired,
      minCompletePeriods: req.minCompletePeriods,
      viable: false,
      reasonIfBlocked:
        'No hay suficientes datos históricos positivos tras los filtros activos para calcular una previsión estadística.',
    };
  }

  if (completeCount < req.minCompletePeriods) {
    return {
      horizonMonths,
      stepsRequired: req.stepsRequired,
      minCompletePeriods: req.minCompletePeriods,
      viable: false,
      reasonIfBlocked: `Histórico insuficiente para ${horizonMonths} meses: se requieren al menos ${req.minCompletePeriods} ${req.unitLabel} (disponibles: ${completeCount}).`,
    };
  }

  return {
    horizonMonths,
    stepsRequired: req.stepsRequired,
    minCompletePeriods: req.minCompletePeriods,
    viable: true,
    reasonIfBlocked: null,
  };
}

function selectMethod(completeCount: number): {
  id: ForecastMethodId;
  name: string;
  description: string;
  paramsCount: number;
} {
  if (completeCount < 6) {
    return {
      id: 'ses',
      name: 'Suavizado Exponencial Simple (SES, α = 0,40)',
      description:
        'Serie corta (4–5 periodos completos): proyecta el nivel suavizado más reciente sin extrapolar pendientes inestables.',
      paramsCount: 1,
    };
  }
  if (completeCount < 12) {
    return {
      id: 'linear_ols',
      name: 'Regresión Lineal Simple (Mínimos Cuadrados, OLS)',
      description:
        'Serie media (6–11 periodos completos): estima la tendencia lineal global equilibrando pendiente y nivel histórico.',
      paramsCount: 2,
    };
  }
  return {
    id: 'holt_damped',
    name: 'Holt Lineal con Tendencia Amortiguada (α = 0,40, β = 0,20, φ = 0,85)',
    description:
      'Serie amplia (≥ 12 periodos completos): pondera nivel y pendiente reciente amortiguando la tendencia a medio plazo para evitar sobreextrapolación.',
    paramsCount: 3,
  };
}

function fitAndPredict(
  values: number[],
  method: ForecastMethodId,
  horizonSteps: number,
  clampNonNegative: boolean
): { forecasts: number[]; inSampleResiduals: number[] } {
  const n = values.length;
  if (n === 0) {
    return { forecasts: Array(horizonSteps).fill(0), inSampleResiduals: [] };
  }

  const clamp = (v: number) => (clampNonNegative ? Math.max(0, v) : v);

  if (method === 'ses') {
    const alpha = 0.4;
    let level = values[0];
    const residuals: number[] = [];
    for (let i = 1; i < n; i += 1) {
      residuals.push(values[i] - level);
      level = alpha * values[i] + (1 - alpha) * level;
    }
    const forecastVal = clamp(level);
    return {
      forecasts: Array(horizonSteps).fill(forecastVal),
      inSampleResiduals: residuals,
    };
  }

  if (method === 'linear_ols') {
    const meanX = (n - 1) / 2;
    const meanY = values.reduce((a, b) => a + b, 0) / n;
    let num = 0;
    let den = 0;
    for (let i = 0; i < n; i += 1) {
      const dx = i - meanX;
      num += dx * (values[i] - meanY);
      den += dx * dx;
    }
    const slope = den > 0 ? num / den : 0;
    const intercept = meanY - slope * meanX;
    const residuals = values.map((y, i) => y - (intercept + slope * i));
    const forecasts: number[] = [];
    for (let h = 1; h <= horizonSteps; h += 1) {
      forecasts.push(clamp(intercept + slope * (n - 1 + h)));
    }
    return { forecasts, inSampleResiduals: residuals };
  }

  // Holt lineal con tendencia amortiguada (Gardner & McKenzie)
  const alpha = 0.4;
  const beta = 0.2;
  const phi = 0.85;
  let level = values[0];
  let trend = n > 1 ? values[1] - values[0] : 0;
  const residuals: number[] = [];

  for (let i = 1; i < n; i += 1) {
    const pred = level + phi * trend;
    residuals.push(values[i] - pred);
    const prevLevel = level;
    level = alpha * values[i] + (1 - alpha) * pred;
    trend = beta * (level - prevLevel) + (1 - beta) * phi * trend;
  }

  const forecasts: number[] = [];
  let dampedSum = 0;
  for (let h = 1; h <= horizonSteps; h += 1) {
    dampedSum += Math.pow(phi, h);
    forecasts.push(clamp(level + dampedSum * trend));
  }
  return { forecasts, inSampleResiduals: residuals };
}

function runRollingBacktest(
  values: number[],
  method: ForecastMethodId,
  clampNonNegative: boolean
): {
  errors: number[];
  mae: number | null;
  rmse: number | null;
  mape: number | null;
} {
  const n = values.length;
  if (n < 6) {
    return { errors: [], mae: null, rmse: null, mape: null };
  }

  const testFolds = Math.min(4, Math.max(2, Math.floor(n / 3)));
  const startIdx = Math.max(4, n - testFolds);
  const errors: number[] = [];
  const absErrors: number[] = [];
  const sqErrors: number[] = [];
  const pctErrors: number[] = [];
  let hasZeroDenominator = false;

  for (let i = startIdx; i < n; i += 1) {
    const trainSlice = values.slice(0, i);
    const { forecasts } = fitAndPredict(trainSlice, method, 1, clampNonNegative);
    const pred = forecasts[0];
    const actual = values[i];
    const err = actual - pred;
    errors.push(err);
    absErrors.push(Math.abs(err));
    sqErrors.push(err * err);
    if (Math.abs(actual) > 1e-6) {
      pctErrors.push((Math.abs(err) / Math.abs(actual)) * 100);
    } else {
      hasZeroDenominator = true;
    }
  }

  const count = errors.length;
  if (count === 0) {
    return { errors: [], mae: null, rmse: null, mape: null };
  }

  const mae = absErrors.reduce((a, b) => a + b, 0) / count;
  const rmse = Math.sqrt(sqErrors.reduce((a, b) => a + b, 0) / count);
  const mape =
    !hasZeroDenominator && pctErrors.length === count
      ? pctErrors.reduce((a, b) => a + b, 0) / count
      : null;

  return { errors, mae, rmse, mape };
}

function estimateResidualSigma(
  backtestErrors: number[],
  inSampleResiduals: number[],
  paramsCount: number
): number | null {
  if (backtestErrors.length >= 2) {
    const mse =
      backtestErrors.reduce((acc, e) => acc + e * e, 0) / backtestErrors.length;
    const sigma = Math.sqrt(mse);
    return Number.isFinite(sigma) && sigma > 0 ? sigma : null;
  }

  const df = inSampleResiduals.length - paramsCount;
  if (inSampleResiduals.length >= 5 && df >= 3) {
    const mse = inSampleResiduals.reduce((acc, e) => acc + e * e, 0) / df;
    const sigma = Math.sqrt(mse);
    return Number.isFinite(sigma) && sigma > 0 ? sigma : null;
  }

  return null;
}

const Z_80 = 1.2816; // Intervalo de prediccion estadistico al 80%

export function computeTimeSeriesForecast(
  rows: VentaIntegradaRow[],
  granularity: Granularity,
  options: {
    enabled: boolean;
    horizonMonths: ForecastHorizonMonths;
  }
): ForecastResult {
  const fullSeries = computeTimeSeries(rows, granularity).filter(
    (p) => p.periodKey !== '9999-99-99'
  );

  const incompletePeriod = detectIncompleteLastPeriod(fullSeries, rows, granularity);
  const trainingSeries = incompletePeriod.excludedFromFit
    ? fullSeries.slice(0, -1)
    : fullSeries;

  const completeCount = trainingSeries.length;
  const gapCount = countCalendarGaps(
    trainingSeries.map((p) => p.periodKey),
    granularity
  );

  const hasNonZeroSignal = trainingSeries.some(
    (p) =>
      Math.abs(p.facturacionNeta) > 0 ||
      p.unidades > 0 ||
      p.pedidosUnicos > 0
  );

  const viability3m = evaluateViability(completeCount, granularity, 3, hasNonZeroSignal);
  const viability6m = evaluateViability(completeCount, granularity, 6, hasNonZeroSignal);

  const effectiveHorizon: ForecastHorizonMonths =
    options.horizonMonths === 6 && !viability6m.viable && viability3m.viable
      ? 3
      : options.horizonMonths;

  const requestedViability = effectiveHorizon === 6 ? viability6m : viability3m;

  if (!requestedViability.viable) {
    return {
      enabled: options.enabled,
      granularity,
      horizonMonths: effectiveHorizon,
      stepsProjected: 0,
      methodId: null,
      methodName: 'Previsión deshabilitada por histórico insuficiente',
      methodDescription:
        requestedViability.reasonIfBlocked ??
        'No existen suficientes periodos completos para proyectar con rigor.',
      completePeriodsCount: completeCount,
      totalValidPeriodsCount: fullSeries.length,
      gapCount,
      incompletePeriod,
      viability3m,
      viability6m,
      isViableForRequested: false,
      hasUncertaintyBand: false,
      uncertaintyReason:
        'Sin banda de incertidumbre al no alcanzarse el mínimo muestral para el horizonte.',
      backtest: {
        available: false,
        reasonIfUnavailable:
          'Se necesitan al menos 6 periodos completos para realizar validación retrospectiva (backtesting).',
        folds: 0,
        maeFacturacion: null,
        rmseFacturacion: null,
        mapeFacturacion: null,
        maeUnidades: null,
        maePedidos: null,
      },
      points: [],
      partialPeriodReference: null,
      trainingLastPeriodKey: trainingSeries[trainingSeries.length - 1]?.periodKey ?? null,
      limitationsNote:
        'Las previsiones requieren una serie histórica mínima de periodos completos para no inducir tendencias artificiales.',
    };
  }

  const method = selectMethod(completeCount);
  const futureSteps = requestedViability.stepsRequired;
  // Si el ultimo periodo de fullSeries se excluyo por incompleto, proyectamos 1 paso adicional para cubrir ese periodo + futureSteps futuros
  const extraPartialStep = incompletePeriod.excludedFromFit ? 1 : 0;
  const totalStepsFromTrainEnd = futureSteps + extraPartialStep;

  const revValues = trainingSeries.map((p) => p.facturacionNeta);
  const costValues = trainingSeries.map((p) => p.costeTotal);
  const unitValues = trainingSeries.map((p) => p.unidades);
  const orderValues = trainingSeries.map((p) => p.pedidosUnicos);
  const erpValues = trainingSeries.map((p) => p.erpFacturacion);
  const shopValues = trainingSeries.map((p) => p.shopFacturacion);

  const clampRev = revValues.every((v) => v >= 0);
  const clampCost = costValues.every((v) => v >= 0);
  const clampUnits = unitValues.every((v) => v >= 0);
  const clampOrders = orderValues.every((v) => v >= 0);
  const clampErp = erpValues.every((v) => v >= 0);
  const clampShop = shopValues.every((v) => v >= 0);

  const revFit = fitAndPredict(revValues, method.id, totalStepsFromTrainEnd, clampRev);
  const costFit = fitAndPredict(costValues, method.id, totalStepsFromTrainEnd, clampCost);
  const unitFit = fitAndPredict(unitValues, method.id, totalStepsFromTrainEnd, clampUnits);
  const orderFit = fitAndPredict(orderValues, method.id, totalStepsFromTrainEnd, clampOrders);
  const erpFit = fitAndPredict(erpValues, method.id, totalStepsFromTrainEnd, clampErp);
  const shopFit = fitAndPredict(shopValues, method.id, totalStepsFromTrainEnd, clampShop);

  const revBt = runRollingBacktest(revValues, method.id, clampRev);
  const unitBt = runRollingBacktest(unitValues, method.id, clampUnits);
  const orderBt = runRollingBacktest(orderValues, method.id, clampOrders);
  const erpBt = runRollingBacktest(erpValues, method.id, clampErp);
  const shopBt = runRollingBacktest(shopValues, method.id, clampShop);

  const revSigma =
    completeCount >= 6
      ? estimateResidualSigma(revBt.errors, revFit.inSampleResiduals, method.paramsCount)
      : null;
  const unitSigma =
    completeCount >= 6
      ? estimateResidualSigma(unitBt.errors, unitFit.inSampleResiduals, method.paramsCount)
      : null;
  const erpSigma =
    completeCount >= 6 && erpValues.some((v) => v > 0)
      ? estimateResidualSigma(erpBt.errors, erpFit.inSampleResiduals, method.paramsCount)
      : null;
  const shopSigma =
    completeCount >= 6 && shopValues.some((v) => v > 0)
      ? estimateResidualSigma(shopBt.errors, shopFit.inSampleResiduals, method.paramsCount)
      : null;

  const hasUncertaintyBand = completeCount >= 6 && revSigma !== null;
  const uncertaintyReason = hasUncertaintyBand
    ? 'Banda al 80% (±1,28·σ·√h) estimada sobre la desviación de los errores históricos en validación retrospectiva; se ensancha con la raíz del horizonte h.'
    : completeCount < 6
      ? 'No se muestra banda de incertidumbre porque con menos de 6 periodos completos no existe muestra suficiente para estimar la varianza residual sin artificialidad.'
      : 'No se muestra banda de incertidumbre al ser nula la dispersión residual histórica.';

  const lastTrainKey = trainingSeries[trainingSeries.length - 1].periodKey;
  const lastAllKey = fullSeries[fullSeries.length - 1].periodKey;

  const buildPointAt = (
    idxInForecasts: number,
    periodKey: string,
    periodLabel: string,
    stepIndex: number,
    isPartialBridge: boolean
  ): ForecastPoint => {
    const rev = revFit.forecasts[idxInForecasts];
    const cost = costFit.forecasts[idxInForecasts];
    const margin = rev - cost;
    const marginPct = rev > 0 ? ((rev - cost) / rev) * 100 : null;
    const units = Math.round(unitFit.forecasts[idxInForecasts]);
    const orders = Math.round(orderFit.forecasts[idxInForecasts]);
    const erp = erpValues.some((v) => v > 0) ? erpFit.forecasts[idxInForecasts] : 0;
    const shop = shopValues.some((v) => v > 0) ? shopFit.forecasts[idxInForecasts] : 0;

    const hScale = Math.sqrt(Math.max(1, idxInForecasts + 1));
    const revHalf = hasUncertaintyBand && revSigma ? Z_80 * revSigma * hScale : null;
    const unitHalf = hasUncertaintyBand && unitSigma ? Z_80 * unitSigma * hScale : null;
    const erpHalf = hasUncertaintyBand && erpSigma ? Z_80 * erpSigma * hScale : null;
    const shopHalf = hasUncertaintyBand && shopSigma ? Z_80 * shopSigma * hScale : null;

    return {
      periodKey,
      periodLabel,
      stepIndex,
      isPartialBridge,
      facturacionNeta: rev,
      facturacionLower:
        revHalf !== null ? (clampRev ? Math.max(0, rev - revHalf) : rev - revHalf) : null,
      facturacionUpper: revHalf !== null ? rev + revHalf : null,
      costeTotal: cost,
      margenBruto: margin,
      margenPorcentual: marginPct,
      unidades: units,
      unidadesLower:
        unitHalf !== null ? Math.max(0, Math.round(units - unitHalf)) : null,
      unidadesUpper: unitHalf !== null ? Math.round(units + unitHalf) : null,
      pedidosUnicos: orders,
      erpFacturacion: erp,
      erpLower:
        erpHalf !== null ? (clampErp ? Math.max(0, erp - erpHalf) : erp - erpHalf) : null,
      erpUpper: erpHalf !== null ? erp + erpHalf : null,
      shopFacturacion: shop,
      shopLower:
        shopHalf !== null ? (clampShop ? Math.max(0, shop - shopHalf) : shop - shopHalf) : null,
      shopUpper: shopHalf !== null ? shop + shopHalf : null,
    };
  };

  let partialPeriodReference: ForecastPoint | null = null;
  if (incompletePeriod.excludedFromFit && incompletePeriod.periodKey) {
    const lastPt = fullSeries[fullSeries.length - 1];
    partialPeriodReference = buildPointAt(
      0,
      lastPt.periodKey,
      lastPt.periodLabel,
      0,
      true
    );
  }

  const points: ForecastPoint[] = [];
  for (let s = 1; s <= futureSteps; s += 1) {
    const forecastIdx = extraPartialStep + (s - 1);
    const nextMeta = nextPeriodStep(lastAllKey, granularity, s);
    points.push(buildPointAt(forecastIdx, nextMeta.key, nextMeta.label, s, false));
  }

  const backtest: BacktestMetrics =
    revBt.errors.length >= 2
      ? {
          available: true,
          reasonIfUnavailable: null,
          folds: revBt.errors.length,
          maeFacturacion: revBt.mae,
          rmseFacturacion: revBt.rmse,
          mapeFacturacion: revBt.mape,
          maeUnidades: unitBt.mae,
          maePedidos: orderBt.mae,
        }
      : {
          available: false,
          reasonIfUnavailable:
            'Se necesitan al menos 6 periodos completos para evaluar el error mediante backtesting (rolling origin).',
          folds: 0,
          maeFacturacion: null,
          rmseFacturacion: null,
          mapeFacturacion: null,
          maeUnidades: null,
          maePedidos: null,
        };

  return {
    enabled: options.enabled,
    granularity,
    horizonMonths: effectiveHorizon,
    stepsProjected: points.length,
    methodId: method.id,
    methodName: method.name,
    methodDescription: method.description,
    completePeriodsCount: completeCount,
    totalValidPeriodsCount: fullSeries.length,
    gapCount,
    incompletePeriod,
    viability3m,
    viability6m,
    isViableForRequested: true,
    hasUncertaintyBand,
    uncertaintyReason,
    backtest,
    points,
    partialPeriodReference,
    trainingLastPeriodKey: lastTrainKey,
    limitationsNote:
      'Las previsiones son extrapolaciones estadísticas sobre el histórico filtrado (no son garantías futuras): son sensibles a cambios bruscos de demanda, campañas comerciales, estacionalidad anual no observada, huecos en la serie, periodos parciales o filtros muy restrictivos.',
  };
}
