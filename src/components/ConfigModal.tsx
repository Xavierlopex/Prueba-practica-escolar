import React, { useEffect, useState } from 'react';
import { Database, Search, X } from 'lucide-react';
import { BigQueryConfig } from '../types/bigquery';
import {
  DiscoveredDataset,
  listDatasetTables,
  listProjectDatasets,
} from '../services/bigquery';

interface ConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: BigQueryConfig;
  accessToken: string | null;
  onApply: (next: BigQueryConfig) => void;
}

export const ConfigModal: React.FC<ConfigModalProps> = ({
  isOpen,
  onClose,
  config,
  accessToken,
  onApply,
}) => {
  const [draft, setDraft] = useState<BigQueryConfig>(config);
  const [datasets, setDatasets] = useState<DiscoveredDataset[]>([]);
  const [tables, setTables] = useState<Array<{ id: string; type: string }>>([]);
  const [discoverMsg, setDiscoverMsg] = useState<string | null>(null);
  const [isDiscovering, setIsDiscovering] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setDraft(config);
      setDiscoverMsg(null);
    }
  }, [isOpen, config]);

  if (!isOpen) return null;

  const handleDiscoverDatasets = async () => {
    if (!accessToken) {
      setDiscoverMsg('Inicia sesión primero para consultar los datasets disponibles.');
      return;
    }
    setIsDiscovering(true);
    setDiscoverMsg(null);
    try {
      const list = await listProjectDatasets(accessToken, draft.projectId);
      setDatasets(list);
      if (list.length === 0) {
        setDiscoverMsg(`No se encontraron datasets accesibles en ${draft.projectId}.`);
      }
    } catch (err: unknown) {
      setDiscoverMsg(err instanceof Error ? err.message : 'Error listando datasets.');
    } finally {
      setIsDiscovering(false);
    }
  };

  const handleDiscoverTables = async (datasetId: string) => {
    if (!accessToken) return;
    setIsDiscovering(true);
    setDiscoverMsg(null);
    try {
      const list = await listDatasetTables(accessToken, draft.projectId, datasetId);
      setTables(list);
      if (list.length === 0) {
        setDiscoverMsg(`El dataset ${datasetId} no contiene vistas ni tablas accesibles.`);
      }
    } catch (err: unknown) {
      setDiscoverMsg(err instanceof Error ? err.message : 'Error listando vistas.');
    } finally {
      setIsDiscovering(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onApply({
      ...draft,
      projectId: draft.projectId.trim(),
      datasetId: draft.datasetId.trim(),
      viewName: draft.viewName.trim(),
      location: draft.location.trim() || 'EU',
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#1A211D]/45 flex items-center justify-center p-4">
      <div className="bg-white border border-[#E2DFD5] rounded-xl max-w-xl w-full shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#ECE9E1]">
          <div className="flex items-center gap-2.5">
            <Database className="w-4 h-4 text-[#2C4A3E]" />
            <h2 className="text-base font-semibold text-[#1A211D]">
              Configuración de fuente BigQuery
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-[#545D57] hover:text-[#1A211D] hover:bg-[#FAF9F5] cursor-pointer"
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#545D57] mb-1">
                Proyecto de trabajo
              </label>
              <input
                type="text"
                value={draft.projectId}
                onChange={(e) => setDraft({ ...draft, projectId: e.target.value })}
                required
                className="w-full px-3 py-2 text-xs font-mono-tabular bg-[#FAF9F5] border border-[#D5D1C7] rounded-md focus:outline-none focus:border-[#2C4A3E]"
              />
              <div className="mt-1 flex gap-2 text-[11px] text-[#6B736E]">
                <button
                  type="button"
                  onClick={() => setDraft({ ...draft, projectId: 'gen-lang-client-0392910219' })}
                  className="hover:text-[#2C4A3E] underline cursor-pointer"
                >
                  gen-lang-client-0392910219
                </button>
                <button
                  type="button"
                  onClick={() => setDraft({ ...draft, projectId: 'conservas-del-andarax-bi' })}
                  className="hover:text-[#2C4A3E] underline cursor-pointer"
                >
                  conservas-del-andarax-bi
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#545D57] mb-1">
                Ubicación BigQuery
              </label>
              <input
                type="text"
                value={draft.location}
                onChange={(e) => setDraft({ ...draft, location: e.target.value })}
                required
                className="w-full px-3 py-2 text-xs font-mono-tabular bg-[#FAF9F5] border border-[#D5D1C7] rounded-md focus:outline-none focus:border-[#2C4A3E]"
              />
              <p className="mt-1 text-[11px] text-[#6B736E]">
                Región requerida para datos de Conservas del Andarax: EU
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#545D57] mb-1">
                Dataset destino
              </label>
              <input
                type="text"
                value={draft.datasetId}
                onChange={(e) => setDraft({ ...draft, datasetId: e.target.value })}
                required
                className="w-full px-3 py-2 text-xs font-mono-tabular bg-[#FAF9F5] border border-[#D5D1C7] rounded-md focus:outline-none focus:border-[#2C4A3E]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#545D57] mb-1">
                Vista lógica / tabla
              </label>
              <input
                type="text"
                value={draft.viewName}
                onChange={(e) => setDraft({ ...draft, viewName: e.target.value })}
                required
                className="w-full px-3 py-2 text-xs font-mono-tabular bg-[#FAF9F5] border border-[#D5D1C7] rounded-md focus:outline-none focus:border-[#2C4A3E]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#545D57] mb-1">
              Límite de filas por consulta (protección Sandbox)
            </label>
            <select
              value={draft.maxRows}
              onChange={(e) => setDraft({ ...draft, maxRows: Number(e.target.value) })}
              className="w-full px-3 py-2 text-xs font-mono-tabular bg-[#FAF9F5] border border-[#D5D1C7] rounded-md focus:outline-none focus:border-[#2C4A3E]"
            >
              <option value={10000}>10.000 filas</option>
              <option value={25000}>25.000 filas</option>
              <option value={50000}>50.000 filas (recomendado)</option>
              <option value={100000}>100.000 filas (máximo)</option>
            </select>
          </div>

          {/* Dataset Discovery */}
          <div className="pt-2 border-t border-[#ECE9E1] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#545D57]">
                Explorador de datasets en el proyecto
              </span>
              <button
                type="button"
                onClick={handleDiscoverDatasets}
                disabled={isDiscovering}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#D5D1C7] text-xs font-medium text-[#1A211D] hover:bg-[#FAF9F5] cursor-pointer disabled:opacity-50"
              >
                <Search className="w-3.5 h-3.5" />
                {isDiscovering ? 'Consultando...' : 'Detectar datasets'}
              </button>
            </div>

            {discoverMsg && (
              <p className="text-xs text-[#B54D32]">{discoverMsg}</p>
            )}

            {datasets.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {datasets.map((ds) => (
                  <button
                    key={ds.id}
                    type="button"
                    onClick={() => {
                      setDraft({ ...draft, datasetId: ds.id, location: ds.location || 'EU' });
                      handleDiscoverTables(ds.id);
                    }}
                    className={`px-2.5 py-1 rounded text-xs font-mono-tabular border cursor-pointer ${
                      draft.datasetId === ds.id
                        ? 'bg-[#2C4A3E] text-white border-[#2C4A3E]'
                        : 'bg-[#FAF9F5] text-[#1A211D] border-[#D5D1C7] hover:border-[#2C4A3E]'
                    }`}
                  >
                    {ds.id} ({ds.location})
                  </button>
                ))}
              </div>
            )}

            {tables.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {tables.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setDraft({ ...draft, viewName: t.id })}
                    className={`px-2.5 py-1 rounded text-xs font-mono-tabular border cursor-pointer ${
                      draft.viewName === t.id
                        ? 'bg-[#B54D32] text-white border-[#B54D32]'
                        : 'bg-white text-[#545D57] border-[#E2DFD5] hover:border-[#B54D32]'
                    }`}
                  >
                    {t.id} · {t.type}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#ECE9E1]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-[#545D57] hover:text-[#1A211D] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-md bg-[#2C4A3E] text-white text-xs font-semibold hover:bg-[#233B31] transition-colors cursor-pointer"
            >
              Guardar y consultar vista
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
