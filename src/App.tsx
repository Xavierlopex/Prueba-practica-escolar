import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertCircle,
  BarChart3,
  Clock,
  Database,
  GitCompare,
  Globe2,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import {
  BigQueryConfig,
  BigQueryErrorInfo,
  FilterState,
  NavSection,
  QueryMetadata,
  VentaIntegradaRow,
} from './types/bigquery';
import {
  clearAccessToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './services/auth';
import {
  DEFAULT_BIGQUERY_CONFIG,
  fetchVentasIntegradas,
} from './services/bigquery';
import {
  applyFilters,
  CoherenceFilterMode,
  computeAggregatedMetrics,
  computeClientRows,
  computeCoherenceAudit,
  computeDimensionBreakdown,
  computeProductRows,
  computeSourceComparison,
  computeTimeSeries,
  extractFilterOptions,
  filterCoherenceRows,
} from './utils/analytics';
import {
  computeTimeSeriesForecast,
  ForecastHorizonMonths,
} from './utils/forecasting';
import {
  COHERENCE_AUDIT_EXPORT_COLUMNS,
  NUEVO_SOURCE_BREAKDOWN_EXPORT_COLUMNS,
  NUEVO_STATUS_EXPORT_COLUMNS,
  QUALITY_AUDIT_WITH_COHERENCE_COLUMNS,
  RAW_VENTAS_EXPORT_COLUMNS,
  ExportColumn,
  ExportSheet,
  NuevoStatusExportRow,
  buildDynamicRecordExportColumns,
  buildSomosFrutaCatalogExportColumns,
  exportMultiSheetXlsx,
  exportToCsv,
  exportToXlsx,
} from './utils/export';
import {
  AnalisisNuevoData,
  SomosFrutaCatalogProduct,
} from './types/analisisNuevo';
import { fetchAnalisisNuevoData } from './services/analisisNuevo';
import { formatBytes, formatInteger, formatTimestamp } from './utils/format';
import { ConnectionScreen } from './components/ConnectionScreen';
import { ConfigModal } from './components/ConfigModal';
import { GlobalFilters } from './components/GlobalFilters';
import { ExecutiveDashboard } from './components/views/ExecutiveDashboard';
import { TimeEvolutionView } from './components/views/TimeEvolutionView';
import { SourceComparisonView } from './components/views/SourceComparisonView';
import { ClientsView } from './components/views/ClientsView';
import { ProductsView } from './components/views/ProductsView';
import { ChannelsGeographyView } from './components/views/ChannelsGeographyView';
import {
  OperationsQualityView,
  QualityExportScope,
} from './components/views/OperationsQualityView';
import { NuevoDatasetBlock } from './components/NuevoDatasetBlock';
import { BiAssistantWidget } from './components/BiAssistantWidget';

const CONFIG_STORAGE_KEY = 'conservas_andarax_bq_config_v1';

function loadSavedConfig(): BigQueryConfig {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return DEFAULT_BIGQUERY_CONFIG;
    const parsed = JSON.parse(raw) as Partial<BigQueryConfig>;
    return {
      projectId: parsed.projectId || DEFAULT_BIGQUERY_CONFIG.projectId,
      datasetId: parsed.datasetId || DEFAULT_BIGQUERY_CONFIG.datasetId,
      viewName: parsed.viewName || DEFAULT_BIGQUERY_CONFIG.viewName,
      location: parsed.location || DEFAULT_BIGQUERY_CONFIG.location,
      maxRows: parsed.maxRows || DEFAULT_BIGQUERY_CONFIG.maxRows,
    };
  } catch {
    return DEFAULT_BIGQUERY_CONFIG;
  }
}

const INITIAL_FILTERS: FilterState = {
  dateFrom: '',
  dateTo: '',
  granularity: 'month',
  system: 'ALL',
  channel: 'ALL',
  country: 'ALL',
  region: 'ALL',
  status: 'ALL',
  validityMode: 'valid_only',
  search: '',
};

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'dashboard',
    label: 'Dashboard Ejecutivo',
    subtitle: 'KPIs y visión global',
    icon: LayoutDashboard,
  },
  {
    id: 'temporal',
    label: 'Evolución Temporal',
    subtitle: 'Tendencias por periodo',
    icon: Clock,
  },
  {
    id: 'fuentes',
    label: 'Comparación de Fuentes',
    subtitle: 'ERP vs. SHOP',
    icon: GitCompare,
  },
  {
    id: 'clientes',
    label: 'Clientes',
    subtitle: 'Ranking y cartera',
    icon: Users,
  },
  {
    id: 'productos',
    label: 'Productos',
    subtitle: 'Catálogo y márgenes',
    icon: Package,
  },
  {
    id: 'canales',
    label: 'Canales y Geografía',
    subtitle: 'Canales, país y provincia',
    icon: Globe2,
  },
  {
    id: 'calidad',
    label: 'Operaciones y Calidad',
    subtitle: 'Auditoría de datos',
    icon: ShieldAlert,
  },
];

export default function App() {
  const [config, setConfig] = useState<BigQueryConfig>(loadSavedConfig);
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [needsAuth, setNeedsAuth] = useState<boolean>(true);
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [rows, setRows] = useState<VentaIntegradaRow[]>([]);
  const [queryMeta, setQueryMeta] = useState<QueryMetadata | null>(null);
  const [isLoadingData, setIsLoadingData] = useState<boolean>(false);
  const [loadingProgress, setLoadingProgress] = useState<number>(0);
  const [bqError, setBqError] = useState<BigQueryErrorInfo | null>(null);

  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [filters, setFilters] = useState<FilterState>(INITIAL_FILTERS);
  const [isConfigOpen, setIsConfigOpen] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [forecastEnabled, setForecastEnabled] = useState<boolean>(true);
  const [forecastHorizon, setForecastHorizon] = useState<ForecastHorizonMonths>(3);
  const [coherenceFilter, setCoherenceFilter] =
    useState<CoherenceFilterMode>('all_flagged');
  const [coherenceQuery, setCoherenceQuery] = useState<string>('');
  const [qualityExportScope, setQualityExportScope] =
    useState<QualityExportScope>('audit_with_coherence');
  const [analisisNuevo, setAnalisisNuevo] = useState<AnalisisNuevoData | null>(null);
  const [isLoadingNuevo, setIsLoadingNuevo] = useState<boolean>(false);
  const [includeNuevoInExport, setIncludeNuevoInExport] = useState<boolean>(true);

  const updateConfig = useCallback((next: BigQueryConfig) => {
    setConfig(next);
    try {
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota issues
    }
  }, []);

  const loadBigQueryData = useCallback(
    async (tokenToUse: string, cfg: BigQueryConfig) => {
      setIsLoadingData(true);
      setIsLoadingNuevo(true);
      setLoadingProgress(0);
      setBqError(null);
      try {
        const [mainOutcome, nuevoOutcome] = await Promise.allSettled([
          fetchVentasIntegradas(tokenToUse, cfg, (count) => {
            setLoadingProgress(count);
          }),
          fetchAnalisisNuevoData(tokenToUse, cfg),
        ]);

        if (nuevoOutcome.status === 'fulfilled') {
          setAnalisisNuevo(nuevoOutcome.value);
        }

        if (mainOutcome.status === 'fulfilled') {
          setRows(mainOutcome.value.rows);
          setQueryMeta(mainOutcome.value.metadata);
        } else {
          throw mainOutcome.reason;
        }
      } catch (err: unknown) {
        const typedErr = err as BigQueryErrorInfo;
        if (typedErr && typeof typedErr === 'object' && 'diagnosis' in typedErr) {
          setBqError(typedErr);
          if (typedErr.isAuthError) {
            clearAccessToken();
            setAccessToken(null);
            setNeedsAuth(true);
          }
        } else {
          setBqError({
            code: null,
            status: 'UNKNOWN_ERROR',
            reason: 'unknown',
            message: err instanceof Error ? err.message : 'Error inesperado al consultar BigQuery.',
            diagnosis: 'No se pudo completar la lectura de ventas_integradas.',
            steps: ['Verifica tu conexión e inténtalo de nuevo.'],
            isAuthError: false,
          });
        }
      } finally {
        setIsLoadingData(false);
        setIsLoadingNuevo(false);
      }
    },
    []
  );

  useEffect(() => {
    const unsubscribe = initAuth(
      (authedUser, token) => {
        setUser(authedUser);
        setAccessToken(token);
        setNeedsAuth(false);
      },
      (maybeUser) => {
        setUser(maybeUser);
        setAccessToken(null);
        setNeedsAuth(true);
      }
    );
    return () => unsubscribe();
  }, []);

  const handleSignIn = async () => {
    setIsSigningIn(true);
    setAuthError(null);
    setBqError(null);
    try {
      const result = await googleSignIn();
      setUser(result.user);
      setAccessToken(result.accessToken);
      setNeedsAuth(false);
      await loadBigQueryData(result.accessToken, config);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo completar el inicio de sesión con Google.';
      setAuthError(msg);
      setNeedsAuth(true);
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    setUser(null);
    setAccessToken(null);
    setRows([]);
    setAnalisisNuevo(null);
    setQueryMeta(null);
    setBqError(null);
    setNeedsAuth(true);
  };

  const handleRefresh = async () => {
    const token = accessToken || getAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return;
    }
    await loadBigQueryData(token, config);
  };

  const handleApplyConfig = async (nextConfig: BigQueryConfig) => {
    updateConfig(nextConfig);
    const token = accessToken || getAccessToken();
    if (token) {
      await loadBigQueryData(token, nextConfig);
    }
  };

  // Filtered datasets
  const filterOptions = useMemo(() => extractFilterOptions(rows), [rows]);
  const filteredRows = useMemo(() => applyFilters(rows, filters), [rows, filters]);
  const auditRows = useMemo(
    () => applyFilters(rows, filters, { ignoreValidity: true }),
    [rows, filters]
  );
  const metrics = useMemo(() => computeAggregatedMetrics(filteredRows), [filteredRows]);
  const coherenceSummary = useMemo(
    () => computeCoherenceAudit(filteredRows),
    [filteredRows]
  );
  const coherenceFilteredRows = useMemo(
    () => filterCoherenceRows(coherenceSummary.rows, coherenceFilter, coherenceQuery),
    [coherenceSummary.rows, coherenceFilter, coherenceQuery]
  );
  const forecast = useMemo(
    () =>
      computeTimeSeriesForecast(filteredRows, filters.granularity, {
        enabled: forecastEnabled,
        horizonMonths: forecastHorizon,
      }),
    [filteredRows, filters.granularity, forecastEnabled, forecastHorizon]
  );

  // Context-aware Export Handler (exports current active table)
  const buildSectionExport = (): {
    data: unknown[];
    columns: ExportColumn<any>[];
    filename: string;
    sheetName: string;
  } => {
    if (activeSection === 'temporal') {
      const data = computeTimeSeries(filteredRows, filters.granularity);
      return {
        filename: `andarax_evolucion_temporal_${filters.granularity}`,
        sheetName: 'Evolucion Temporal',
        data,
        columns: [
          { header: 'Periodo', accessor: (r) => r.periodLabel, type: 'string' },
          { header: 'Pedidos únicos', accessor: (r) => r.pedidosUnicos, type: 'integer' },
          { header: 'Clientes únicos', accessor: (r) => r.clientesUnicos, type: 'integer' },
          { header: 'Unidades', accessor: (r) => r.unidades, type: 'number' },
          { header: 'Facturación neta', accessor: (r) => r.facturacionNeta, type: 'currency' },
          { header: 'Coste total', accessor: (r) => r.costeTotal, type: 'currency' },
          { header: 'Margen bruto', accessor: (r) => r.margenBruto, type: 'currency' },
          { header: 'Margen %', accessor: (r) => r.margenPorcentual, type: 'percent' },
          { header: 'Ticket medio', accessor: (r) => r.ticketMedio, type: 'currency' },
        ],
      };
    }

    if (activeSection === 'fuentes') {
      const data = computeSourceComparison(filteredRows);
      return {
        filename: 'andarax_comparacion_erp_shop',
        sheetName: 'ERP vs SHOP',
        data,
        columns: [
          { header: 'origen_sistema', accessor: (r) => r.origenSistema, type: 'string' },
          { header: 'Registros', accessor: (r) => r.registros, type: 'integer' },
          { header: 'Pedidos únicos', accessor: (r) => r.pedidosUnicos, type: 'integer' },
          { header: 'Clientes únicos', accessor: (r) => r.clientesUnicos, type: 'integer' },
          { header: 'Unidades', accessor: (r) => r.unidades, type: 'number' },
          { header: 'Facturación neta', accessor: (r) => r.facturacionNeta, type: 'currency' },
          { header: 'Coste total', accessor: (r) => r.costeTotal, type: 'currency' },
          { header: 'Margen bruto', accessor: (r) => r.margenBruto, type: 'currency' },
          { header: 'Margen %', accessor: (r) => r.margenPorcentual, type: 'percent' },
          { header: 'Ticket medio', accessor: (r) => r.ticketMedio, type: 'currency' },
        ],
      };
    }

    if (activeSection === 'clientes') {
      const data = computeClientRows(filteredRows);
      return {
        filename: 'andarax_clientes',
        sheetName: 'Clientes',
        data,
        columns: [
          { header: 'origen_sistema', accessor: (r) => r.origenSistema, type: 'string' },
          { header: 'id_cliente_origen', accessor: (r) => r.idClienteOrigen, type: 'string' },
          { header: 'nombre_cliente', accessor: (r) => r.nombreCliente, type: 'string' },
          { header: 'email_cliente', accessor: (r) => r.emailCliente, type: 'string' },
          { header: 'canal_comercial', accessor: (r) => r.canalComercial, type: 'string' },
          { header: 'pais', accessor: (r) => r.pais, type: 'string' },
          { header: 'region_provincia', accessor: (r) => r.regionProvincia, type: 'string' },
          { header: 'Pedidos únicos', accessor: (r) => r.pedidosUnicos, type: 'integer' },
          { header: 'Unidades', accessor: (r) => r.unidades, type: 'number' },
          { header: 'Facturación neta', accessor: (r) => r.facturacionNeta, type: 'currency' },
          { header: 'Margen bruto', accessor: (r) => r.margenBruto, type: 'currency' },
          { header: 'Margen %', accessor: (r) => r.margenPorcentual, type: 'percent' },
        ],
      };
    }

    if (activeSection === 'productos') {
      const data = computeProductRows(filteredRows);
      return {
        filename: 'andarax_productos',
        sheetName: 'Productos',
        data,
        columns: [
          { header: 'origen_sistema', accessor: (r) => r.origenSistema, type: 'string' },
          { header: 'codigo_producto_comun', accessor: (r) => r.codigoProductoComun, type: 'string' },
          { header: 'codigo_producto_origen', accessor: (r) => r.codigoProductoOrigen, type: 'string' },
          { header: 'nombre_producto', accessor: (r) => r.nombreProducto, type: 'string' },
          { header: 'Unidades', accessor: (r) => r.unidades, type: 'number' },
          { header: 'Precio unitario medio', accessor: (r) => r.precioUnitarioPonderado, type: 'currency' },
          { header: 'Coste unitario medio', accessor: (r) => r.costeUnitarioPonderado, type: 'currency' },
          { header: 'Facturación neta', accessor: (r) => r.facturacionNeta, type: 'currency' },
          { header: 'Coste total', accessor: (r) => r.costeTotal, type: 'currency' },
          { header: 'Margen bruto', accessor: (r) => r.margenBruto, type: 'currency' },
          { header: 'Margen %', accessor: (r) => r.margenPorcentual, type: 'percent' },
        ],
      };
    }

    if (activeSection === 'canales') {
      const data = computeDimensionBreakdown(filteredRows, 'pais_region');
      return {
        filename: 'andarax_canales_geografia',
        sheetName: 'Geografia',
        data,
        columns: [
          { header: 'País', accessor: (r) => r.secondaryLabel, type: 'string' },
          { header: 'Región / Provincia', accessor: (r) => r.label, type: 'string' },
          { header: 'Pedidos únicos', accessor: (r) => r.pedidosUnicos, type: 'integer' },
          { header: 'Clientes únicos', accessor: (r) => r.clientesUnicos, type: 'integer' },
          { header: 'Unidades', accessor: (r) => r.unidades, type: 'number' },
          { header: 'Facturación neta', accessor: (r) => r.facturacionNeta, type: 'currency' },
          { header: 'Cuota %', accessor: (r) => r.shareFacturacion, type: 'percent' },
          { header: 'Margen bruto', accessor: (r) => r.margenBruto, type: 'currency' },
          { header: 'Margen %', accessor: (r) => r.margenPorcentual, type: 'percent' },
        ],
      };
    }

    if (activeSection === 'calidad') {
      if (qualityExportScope === 'coherence_filtered') {
        return {
          filename: `andarax_coherencia_unitaria_${coherenceFilter}`,
          sheetName: 'Coherencia Unitaria',
          data: coherenceFilteredRows,
          columns: COHERENCE_AUDIT_EXPORT_COLUMNS,
        };
      }
      if (qualityExportScope === 'audit_with_coherence') {
        return {
          filename: 'andarax_auditoria_calidad_coherencia',
          sheetName: 'Auditoria y Coherencia',
          data: auditRows,
          columns: QUALITY_AUDIT_WITH_COHERENCE_COLUMNS,
        };
      }
      return {
        filename: 'andarax_auditoria_calidad',
        sheetName: 'Auditoria Calidad',
        data: auditRows,
        columns: RAW_VENTAS_EXPORT_COLUMNS,
      };
    }

    return {
      filename: 'andarax_ventas_integradas_filtradas',
      sheetName: 'Ventas Integradas',
      data: filteredRows,
      columns: RAW_VENTAS_EXPORT_COLUMNS,
    };
  };

  const buildAnalisisNuevoSheets = (
    catalogOverride?: SomosFrutaCatalogProduct[]
  ): ExportSheet[] => {
    if (!analisisNuevo) return [];

    const search = filters.search.trim().toLowerCase();
    const catalogToExport =
      catalogOverride ??
      (search
        ? analisisNuevo.catalogProducts.filter((p) =>
            [
              p.codigo,
              p.nombre,
              p.categoria,
              p.formato,
              p.disponibilidad,
              p.observacionesCalidad,
              ...Object.values(p.rawRecord).map((v) => (v === null ? '' : String(v))),
            ]
              .filter(Boolean)
              .join(' ')
              .toLowerCase()
              .includes(search)
          )
        : analisisNuevo.catalogProducts);

    const statusRows: NuevoStatusExportRow[] = [
      analisisNuevo.catalogStatus,
      analisisNuevo.factVentasStatus,
      analisisNuevo.integradaConNuevoStatus,
    ].map((st) => ({
      recurso: `${analisisNuevo.projectId}.analisis_nuevo.${st.tableId}`,
      tipo: st.tableType,
      ubicacion: st.location ?? analisisNuevo.location,
      existe: st.exists,
      total_registros: st.totalRows,
      estado_detalle: st.error
        ? `${st.error.diagnosis} (${st.error.status}: ${st.error.message})`
        : st.tableId === 'fact_ventas_somosfruta_nuevo' && st.totalRows === 0
          ? '0 registros de venta cargados (sin datos inventados)'
          : 'Disponible',
    }));

    const sheets: ExportSheet[] = [
      {
        sheetName: 'Estado_analisis_nuevo',
        rows: statusRows,
        columns: NUEVO_STATUS_EXPORT_COLUMNS,
      },
      {
        sheetName: 'Catalogo_SomosFruta',
        rows: catalogToExport,
        columns: buildSomosFrutaCatalogExportColumns(analisisNuevo.catalogColumns),
      },
    ];

    if (analisisNuevo.factVentasStatus.totalRows > 0 && analisisNuevo.factVentasRows.length > 0) {
      sheets.push({
        sheetName: 'FactVentas_SomosFruta',
        rows: applyFilters(analisisNuevo.factVentasRows, filters),
        columns: RAW_VENTAS_EXPORT_COLUMNS,
      });
    } else if (
      analisisNuevo.factVentasStatus.totalRows > 0 &&
      analisisNuevo.factVentasRawRows.length > 0
    ) {
      sheets.push({
        sheetName: 'FactVentas_SomosFruta',
        rows: analisisNuevo.factVentasRawRows,
        columns: buildDynamicRecordExportColumns(analisisNuevo.factVentasStatus.columns),
      });
    } else {
      sheets.push({
        sheetName: 'FactVentas_SomosFruta',
        rows: [
          {
            tabla: 'fact_ventas_somosfruta_nuevo',
            total_registros: 0,
            observacion: analisisNuevo.factVentasStatus.error
              ? analisisNuevo.factVentasStatus.error.diagnosis
              : '0 registros de venta cargados (sin datos inventados)',
          },
        ],
        columns: [
          { header: 'tabla', accessor: (r) => r.tabla, type: 'string' },
          { header: 'total_registros', accessor: (r) => r.total_registros, type: 'integer' },
          { header: 'observacion', accessor: (r) => r.observacion, type: 'string' },
        ],
      });
    }

    if (
      analisisNuevo.integradaConNuevoUsesStandardSchema &&
      analisisNuevo.integradaConNuevoRows.length > 0
    ) {
      sheets.push({
        sheetName: 'Integrada_Con_Nuevo',
        rows: applyFilters(analisisNuevo.integradaConNuevoRows, filters),
        columns: RAW_VENTAS_EXPORT_COLUMNS,
      });
    } else if (analisisNuevo.integradaConNuevoRawBreakdown.length > 0) {
      sheets.push({
        sheetName: 'Integrada_Con_Nuevo',
        rows: analisisNuevo.integradaConNuevoRawBreakdown,
        columns: NUEVO_SOURCE_BREAKDOWN_EXPORT_COLUMNS,
      });
    } else {
      sheets.push({
        sheetName: 'Integrada_Con_Nuevo',
        rows: [
          {
            vista: 'ventas_integradas_con_nuevo',
            total_registros: analisisNuevo.integradaConNuevoStatus.totalRows,
            observacion: analisisNuevo.integradaConNuevoStatus.error
              ? analisisNuevo.integradaConNuevoStatus.error.diagnosis
              : 'Sin filas disponibles bajo los filtros activos',
          },
        ],
        columns: [
          { header: 'vista', accessor: (r) => r.vista, type: 'string' },
          { header: 'total_registros', accessor: (r) => r.total_registros, type: 'integer' },
          { header: 'observacion', accessor: (r) => r.observacion, type: 'string' },
        ],
      });
    }

    return sheets;
  };

  const handleExportCsv = () => {
    const exp = buildSectionExport();
    exportToCsv(exp.data, exp.columns, exp.filename);
  };

  const handleExportXlsx = () => {
    const exp = buildSectionExport();
    const mainSheet: ExportSheet = {
      sheetName: exp.sheetName,
      rows: exp.data,
      columns: exp.columns,
    };
    const extraSheets = includeNuevoInExport ? buildAnalisisNuevoSheets() : [];
    exportMultiSheetXlsx([mainSheet, ...extraSheets], exp.filename);
  };

  const handleExportRawXlsx = () => {
    const mainSheet: ExportSheet = {
      sheetName: 'ventas_integradas',
      rows: filteredRows,
      columns: RAW_VENTAS_EXPORT_COLUMNS,
    };
    const extraSheets = includeNuevoInExport ? buildAnalisisNuevoSheets() : [];
    exportMultiSheetXlsx(
      [mainSheet, ...extraSheets],
      'andarax_ventas_integradas_detalle'
    );
  };

  const handleExportCatalogCsv = (products: SomosFrutaCatalogProduct[]) => {
    exportToCsv(
      products,
      buildSomosFrutaCatalogExportColumns(analisisNuevo?.catalogColumns ?? []),
      'andarax_dim_catalogo_somosfruta_nuevo'
    );
  };

  const handleExportIntegradaNuevoCsv = () => {
    if (!analisisNuevo) return;
    if (analisisNuevo.integradaConNuevoUsesStandardSchema) {
      exportToCsv(
        applyFilters(analisisNuevo.integradaConNuevoRows, filters),
        RAW_VENTAS_EXPORT_COLUMNS,
        'andarax_ventas_integradas_con_nuevo'
      );
      return;
    }
    exportToCsv(
      analisisNuevo.integradaConNuevoRawBreakdown,
      NUEVO_SOURCE_BREAKDOWN_EXPORT_COLUMNS,
      'andarax_ventas_integradas_con_nuevo_fuentes'
    );
  };

  const handleExportNuevoXlsx = (products: SomosFrutaCatalogProduct[]) => {
    const sheets = buildAnalisisNuevoSheets(products);
    if (sheets.length === 0) return;
    exportMultiSheetXlsx(sheets, 'andarax_analisis_nuevo_somosfruta');
  };

  const handleExportCoherenceCsv = () => {
    exportToCsv(
      coherenceFilteredRows,
      COHERENCE_AUDIT_EXPORT_COLUMNS,
      `andarax_coherencia_unitaria_${coherenceFilter}`
    );
  };

  const handleExportCoherenceXlsx = () => {
    exportToXlsx(
      coherenceFilteredRows,
      COHERENCE_AUDIT_EXPORT_COLUMNS,
      `andarax_coherencia_unitaria_${coherenceFilter}`,
      'Coherencia Unitaria'
    );
  };

  // Gate: Unauthenticated OR initial connection error with no loaded rows
  if (needsAuth || !accessToken || (bqError && rows.length === 0 && !isLoadingData)) {
    return (
      <ConnectionScreen
        config={config}
        onChangeConfig={updateConfig}
        onSignIn={handleSignIn}
        isSigningIn={isSigningIn}
        authError={authError}
        bqError={bqError}
        userEmail={user?.email ?? null}
        onRetryQuery={accessToken ? handleRefresh : undefined}
        onSwitchAccount={handleLogout}
      />
    );
  }

  const activeNavInfo = NAV_ITEMS.find((n) => n.id === activeSection)!;

  return (
    <div className="min-h-screen bg-[#F6F5F0] text-[#1A211D] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[264px] lg:shrink-0 bg-[#1F312A] text-[#F2EFE9] border-r border-[#17251F]">
        <div className="px-5 py-5 border-b border-white/10">
          <div className="text-[11px] text-[#B8C4BC] tracking-wide">
            Almería · Andalucía
          </div>
          <div className="font-display text-lg font-semibold text-white leading-snug mt-0.5">
            Conservas del Andarax
          </div>
          <div className="text-[11px] text-[#9EB0A5] mt-1">
            Business Intelligence
          </div>
        </div>

        <nav aria-label="Secciones principales" className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSection(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-white/12 text-white'
                    : 'text-[#C8D2CC] hover:bg-white/6 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{item.label}</div>
                  <div className="text-[11px] text-[#9EB0A5] truncate">{item.subtitle}</div>
                </div>
              </button>
            );
          })}
        </nav>

        {/* Connection & Account Footer in Sidebar */}
        <div className="p-4 border-t border-white/10 space-y-3 text-xs">
          <div className="space-y-1">
            <div className="text-[11px] text-[#9EB0A5]">Vista BigQuery (EU)</div>
            <div className="font-mono-tabular text-[11px] text-[#F2EFE9] break-all">
              {config.projectId}.{config.datasetId}.{config.viewName}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsConfigOpen(true)}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-md bg-white/10 hover:bg-white/15 text-white text-xs font-medium transition-colors cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
            Configurar vista
          </button>

          <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] text-[#9EB0A5]">Cuenta conectada</div>
              <div className="text-xs text-white truncate" title={user?.email ?? ''}>
                {user?.email ?? 'Usuario Google'}
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Cerrar sesión"
              className="p-1.5 rounded hover:bg-white/10 text-[#C8D2CC] hover:text-white cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Header & Drawer */}
      <div className="lg:hidden bg-[#1F312A] text-white px-4 py-3 flex items-center justify-between">
        <div>
          <div className="font-display text-base font-semibold leading-tight">
            Conservas del Andarax
          </div>
          <div className="text-[11px] text-[#B8C4BC]">{activeNavInfo.label}</div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen((v) => !v)}
          className="p-2 rounded-md hover:bg-white/10 cursor-pointer"
          aria-label="Abrir menú"
        >
          {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {mobileMenuOpen && (
        <div className="lg:hidden bg-[#1F312A] text-white border-t border-white/10 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveSection(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-md text-left text-xs font-medium ${
                  active ? 'bg-white/15 text-white' : 'text-[#C8D2CC]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
          <div className="pt-2 mt-2 border-t border-white/10 flex items-center justify-between px-2">
            <button
              type="button"
              onClick={() => {
                setIsConfigOpen(true);
                setMobileMenuOpen(false);
              }}
              className="text-xs text-[#F2EFE9] underline"
            >
              Configurar vista BigQuery
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="text-xs text-[#E6AEA0] underline"
            >
              Cerrar sesión
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Workspace Bar */}
        <header className="bg-white border-b border-[#E2DFD5] px-5 md:px-7 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-[#6B736E]">
              <span>Conservas del Andarax</span>
              <span aria-hidden="true">/</span>
              <span className="font-mono-tabular">
                {config.datasetId}.{config.viewName} ({config.location})
              </span>
            </div>
            <h1 className="font-display text-xl md:text-2xl font-semibold text-[#1A211D] mt-0.5">
              {activeNavInfo.label}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {queryMeta && (
              <div className="text-right text-[11px] text-[#545D57] font-mono-tabular hidden sm:block">
                <div>Última actualización: {formatTimestamp(queryMeta.lastUpdatedAt)}</div>
                <div>
                  {formatInteger(queryMeta.totalRowsFetched)} filas ·{' '}
                  {queryMeta.cacheHit ? 'Caché BQ' : formatBytes(queryMeta.totalBytesProcessed)} ·{' '}
                  {queryMeta.durationMs} ms
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setIsConfigOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#D5D1C7] bg-white text-xs font-medium text-[#1A211D] hover:bg-[#FAF9F5] whitespace-nowrap shrink-0 cursor-pointer lg:hidden"
            >
              <Database className="w-3.5 h-3.5" />
              Vista
            </button>

            <button
              type="button"
              onClick={handleRefresh}
              disabled={isLoadingData}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#2C4A3E] text-white text-xs font-semibold hover:bg-[#233B31] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingData ? 'animate-spin' : ''}`} />
              {isLoadingData
                ? loadingProgress > 0
                  ? `Cargando (${formatInteger(loadingProgress)})...`
                  : 'Consultando BigQuery...'
                : 'Actualizar datos'}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6 lg:p-7 space-y-5 max-w-[1600px] w-full mx-auto">
          {/* Discreet BigQuery Sandbox Notice */}
          <div className="bg-[#FAF9F5] border border-[#E2DFD5] rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#545D57]">
            <div className="flex items-center gap-2 min-w-0">
              <ShieldCheck className="w-4 h-4 text-[#2C4A3E] shrink-0" />
              <span>
                <strong className="font-semibold text-[#1A211D]">Entorno gratuito / BigQuery Sandbox:</strong>{' '}
                lectura directa en ubicación {config.location} sujeta a cuotas de consulta, límites de bytes escaneados sin facturación activa, posible latencia en vista lógica y permisos del usuario autenticado.
                {queryMeta?.truncated && (
                  <span className="text-[#B54D32] font-medium ml-1">
                    (Mostrando el límite configurado de {formatInteger(config.maxRows)} filas.)
                  </span>
                )}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsConfigOpen(true)}
              className="text-xs font-semibold text-[#2C4A3E] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Cambiar origen
            </button>
          </div>

          {/* Non-blocking Refresh Error Banner (if previous rows exist) */}
          {bqError && (
            <div
              role="alert"
              className="bg-[#FDF7F5] border border-[#B54D32]/40 rounded-lg p-4 space-y-2"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-[#B54D32] shrink-0 mt-0.5" />
                  <div className="space-y-1 text-xs">
                    <div className="font-semibold text-[#8C331D]">
                      {bqError.diagnosis}
                    </div>
                    <div className="font-mono-tabular text-[#545D57]">
                      {bqError.status}: {bqError.message}
                    </div>
                    <ul className="list-disc list-inside text-[#3C443F] space-y-0.5 pt-1">
                      {bqError.steps.map((s, idx) => (
                        <li key={idx}>{s}</li>
                      ))}
                    </ul>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleRefresh}
                  className="px-3 py-1.5 rounded bg-[#B54D32] text-white text-xs font-semibold hover:bg-[#9B3E26] shrink-0 cursor-pointer"
                >
                  Reintentar
                </button>
              </div>
            </div>
          )}

          {/* Global Filters */}
          <GlobalFilters
            filters={filters}
            onChange={setFilters}
            onReset={() => setFilters(INITIAL_FILTERS)}
            options={filterOptions}
            onExportCsv={handleExportCsv}
            onExportXlsx={handleExportXlsx}
            onExportRawXlsx={handleExportRawXlsx}
            filteredCount={filteredRows.length}
            totalCount={rows.length}
          />

          {/* Loading State on initial fetch */}
          {isLoadingData && rows.length === 0 ? (
            <div className="bg-white border border-[#E2DFD5] rounded-lg p-12 text-center space-y-3">
              <BarChart3 className="w-8 h-8 text-[#2C4A3E] mx-auto animate-pulse" />
              <div className="text-sm font-semibold text-[#1A211D]">
                Consultando {config.projectId}.{config.datasetId}.{config.viewName} en BigQuery ({config.location})...
              </div>
              <p className="text-xs text-[#6B736E]">
                Ejecutando consulta GoogleSQL de solo lectura con tus credenciales OAuth.
                {loadingProgress > 0
                  ? ` ${formatInteger(loadingProgress)} registros recibidos.`
                  : ''}
              </p>
            </div>
          ) : (
            <>
              {activeSection === 'dashboard' && (
                <ExecutiveDashboard
                  rows={filteredRows}
                  metrics={metrics}
                  granularity={filters.granularity}
                  onNavigate={setActiveSection}
                  forecast={forecast}
                  onToggleForecast={setForecastEnabled}
                  onChangeForecastHorizon={setForecastHorizon}
                />
              )}
              {activeSection === 'temporal' && (
                <TimeEvolutionView
                  rows={filteredRows}
                  metrics={metrics}
                  granularity={filters.granularity}
                  forecast={forecast}
                  onToggleForecast={setForecastEnabled}
                  onChangeForecastHorizon={setForecastHorizon}
                />
              )}
              {activeSection === 'fuentes' && (
                <SourceComparisonView
                  rows={filteredRows}
                  granularity={filters.granularity}
                  forecast={forecast}
                  onToggleForecast={setForecastEnabled}
                  onChangeForecastHorizon={setForecastHorizon}
                />
              )}
              {activeSection === 'clientes' && (
                <ClientsView rows={filteredRows} />
              )}
              {activeSection === 'productos' && (
                <ProductsView rows={filteredRows} />
              )}
              {activeSection === 'canales' && (
                <ChannelsGeographyView rows={filteredRows} />
              )}
              {activeSection === 'calidad' && (
                <OperationsQualityView
                  auditRows={auditRows}
                  filteredRowsCount={filteredRows.length}
                  validityMode={filters.validityMode}
                  isGlobalValidOnlyActive={filters.validityMode === 'valid_only'}
                  coherenceSummary={coherenceSummary}
                  coherenceFilteredRows={coherenceFilteredRows}
                  coherenceFilter={coherenceFilter}
                  onChangeCoherenceFilter={setCoherenceFilter}
                  coherenceQuery={coherenceQuery}
                  onChangeCoherenceQuery={setCoherenceQuery}
                  qualityExportScope={qualityExportScope}
                  onChangeQualityExportScope={setQualityExportScope}
                  onExportCoherenceCsv={handleExportCoherenceCsv}
                  onExportCoherenceXlsx={handleExportCoherenceXlsx}
                />
              )}
            </>
          )}

          {/* Bloque dedicado analisis_nuevo - SomosFruta debajo del contenido principal de cada vista */}
          <NuevoDatasetBlock
            data={analisisNuevo}
            isLoading={isLoadingNuevo || isLoadingData}
            filters={filters}
            activeSection={activeSection}
            existingMetrics={metrics}
            includeNuevoInExport={includeNuevoInExport}
            onToggleIncludeNuevoInExport={setIncludeNuevoInExport}
            onExportCatalogCsv={handleExportCatalogCsv}
            onExportIntegradaNuevoCsv={handleExportIntegradaNuevoCsv}
            onExportNuevoXlsx={handleExportNuevoXlsx}
          />
        </main>
      </div>

      <ConfigModal
        isOpen={isConfigOpen}
        onClose={() => setIsConfigOpen(false)}
        config={config}
        accessToken={accessToken}
        onApply={handleApplyConfig}
      />

      <BiAssistantWidget
        accessToken={accessToken}
        config={config}
        filters={filters}
        activeSection={activeSection}
        onOpenConfig={() => setIsConfigOpen(true)}
        onSessionExpired={() => {
          clearAccessToken();
          setAccessToken(null);
          setNeedsAuth(true);
        }}
      />
    </div>
  );
}
