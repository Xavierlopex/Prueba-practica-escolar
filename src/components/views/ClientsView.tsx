import React, { useMemo, useState } from 'react';
import { ArrowDownUp, Search } from 'lucide-react';
import { VentaIntegradaRow } from '../../types/bigquery';
import { ClientSummary, computeClientRows } from '../../utils/analytics';
import {
  formatCurrency,
  formatInteger,
  formatPercent,
} from '../../utils/format';
import { HorizontalBarList } from '../Charts';

interface ClientsViewProps {
  rows: VentaIntegradaRow[];
}

type ClientSortKey =
  | 'nombreCliente'
  | 'origenSistema'
  | 'pedidosUnicos'
  | 'unidades'
  | 'facturacionNeta'
  | 'margenBruto'
  | 'margenPorcentual';

const PAGE_SIZE = 25;

export const ClientsView: React.FC<ClientsViewProps> = ({ rows }) => {
  const [localSearch, setLocalSearch] = useState('');
  const [sortKey, setSortKey] = useState<ClientSortKey>('facturacionNeta');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  const clients = useMemo(() => computeClientRows(rows), [rows]);

  const filteredClients = useMemo(() => {
    const q = localSearch.trim().toLowerCase();
    const list = q
      ? clients.filter((c) =>
          [
            c.nombreCliente,
            c.idClienteOrigen,
            c.emailCliente,
            c.canalComercial,
            c.pais,
            c.regionProvincia,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase()
            .includes(q)
        )
      : clients;

    const sorted = [...list].sort((a: ClientSummary, b: ClientSummary) => {
      let cmp = 0;
      if (sortKey === 'nombreCliente' || sortKey === 'origenSistema') {
        cmp = a[sortKey].localeCompare(b[sortKey], 'es');
      } else {
        const av = a[sortKey] ?? -Infinity;
        const bv = b[sortKey] ?? -Infinity;
        cmp = av - bv;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return sorted;
  }, [clients, localSearch, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredClients.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filteredClients.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  const toggleSort = (key: ClientSortKey) => {
    setPage(1);
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'nombreCliente' ? 'asc' : 'desc');
    }
  };

  return (
    <div className="space-y-5">
      {/* Top 10 Ranking Visual */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-[#E2DFD5] rounded-lg p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-[#1A211D]">
              Top 10 clientes por facturación neta
            </h3>
            <p className="text-xs text-[#6B736E]">
              Identificados mediante clave compuesta (origen_sistema, id_cliente_origen)
            </p>
          </div>
          <HorizontalBarList
            items={clients.slice(0, 10).map((c) => ({
              label: c.nombreCliente,
              secondary: `${c.origenSistema} · ${c.idClienteOrigen}`,
              value: c.facturacionNeta,
              formattedValue: formatCurrency(c.facturacionNeta),
              extraText: `${formatInteger(c.pedidosUnicos)} ped.`,
              accent: c.origenSistema === 'SHOP' ? 'terracotta' : 'olive',
            }))}
          />
        </div>

        <div className="bg-white border border-[#E2DFD5] rounded-lg p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-[#1A211D]">
              Top 10 clientes por margen bruto
            </h3>
            <p className="text-xs text-[#6B736E]">
              Contribución económica directa y margen porcentual agregado
            </p>
          </div>
          <HorizontalBarList
            items={[...clients]
              .sort((a, b) => b.margenBruto - a.margenBruto)
              .slice(0, 10)
              .map((c) => ({
                label: c.nombreCliente,
                secondary: c.origenSistema,
                value: Math.max(0, c.margenBruto),
                formattedValue: formatCurrency(c.margenBruto),
                extraText: formatPercent(c.margenPorcentual),
                accent: c.origenSistema === 'SHOP' ? 'terracotta' : 'olive',
              }))}
          />
        </div>
      </div>

      {/* Full Clients Table */}
      <div className="bg-white border border-[#E2DFD5] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#ECE9E1] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#1A211D]">
              Directorio analítico de clientes ({formatInteger(filteredClients.length)})
            </h3>
            <p className="text-[11px] text-[#6B736E]">
              Los clientes ERP y SHOP se mantienen separados por origen_sistema
            </p>
          </div>

          <div className="relative min-w-[240px]">
            <Search className="w-3.5 h-3.5 text-[#6B736E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={localSearch}
              onChange={(e) => {
                setLocalSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Filtrar cliente, ID, email..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#FAF9F5] border border-[#D5D1C7] rounded-md focus:outline-none focus:border-[#2C4A3E]"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#FAF9F5] text-[#545D57] border-b border-[#ECE9E1]">
              <tr>
                <th className="text-left font-medium px-4 py-2.5">
                  <button
                    type="button"
                    onClick={() => toggleSort('nombreCliente')}
                    className="inline-flex items-center gap-1 hover:text-[#1A211D] cursor-pointer"
                  >
                    <span>Cliente / ID origen</span>
                    <ArrowDownUp className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="text-left font-medium px-3 py-2.5">Email (SHOP)</th>
                <th className="text-left font-medium px-3 py-2.5">
                  <button
                    type="button"
                    onClick={() => toggleSort('origenSistema')}
                    className="inline-flex items-center gap-1 hover:text-[#1A211D] cursor-pointer"
                  >
                    <span>Origen</span>
                    <ArrowDownUp className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="text-left font-medium px-3 py-2.5">Canal</th>
                <th className="text-left font-medium px-3 py-2.5">País / Provincia</th>
                <th className="text-right font-medium px-3 py-2.5">
                  <button
                    type="button"
                    onClick={() => toggleSort('pedidosUnicos')}
                    className="inline-flex items-center gap-1 hover:text-[#1A211D] cursor-pointer"
                  >
                    <span>Pedidos</span>
                    <ArrowDownUp className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="text-right font-medium px-3 py-2.5">
                  <button
                    type="button"
                    onClick={() => toggleSort('unidades')}
                    className="inline-flex items-center gap-1 hover:text-[#1A211D] cursor-pointer"
                  >
                    <span>Unidades</span>
                    <ArrowDownUp className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="text-right font-medium px-3 py-2.5">
                  <button
                    type="button"
                    onClick={() => toggleSort('facturacionNeta')}
                    className="inline-flex items-center gap-1 hover:text-[#1A211D] cursor-pointer"
                  >
                    <span>Facturación</span>
                    <ArrowDownUp className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="text-right font-medium px-3 py-2.5">
                  <button
                    type="button"
                    onClick={() => toggleSort('margenBruto')}
                    className="inline-flex items-center gap-1 hover:text-[#1A211D] cursor-pointer"
                  >
                    <span>Margen bruto</span>
                    <ArrowDownUp className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="text-right font-medium px-4 py-2.5">
                  <button
                    type="button"
                    onClick={() => toggleSort('margenPorcentual')}
                    className="inline-flex items-center gap-1 hover:text-[#1A211D] cursor-pointer"
                  >
                    <span>Margen %</span>
                    <ArrowDownUp className="w-3 h-3 opacity-60" />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE9E1]">
              {pageItems.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-8 text-center text-[#6B736E]">
                    No hay clientes que coincidan con la búsqueda o filtros.
                  </td>
                </tr>
              ) : (
                pageItems.map((c) => (
                  <tr key={c.compositeKey} className="hover:bg-[#FAF9F5]">
                    <td className="px-4 py-2.5 max-w-[220px]">
                      <div className="font-medium text-[#1A211D] truncate" title={c.nombreCliente}>
                        {c.nombreCliente}
                      </div>
                      <div className="text-[11px] text-[#6B736E] font-mono-tabular">
                        {c.idClienteOrigen}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-[#545D57] max-w-[180px] truncate" title={c.emailCliente ?? ''}>
                      {c.emailCliente ?? '—'}
                    </td>
                    <td className="px-3 py-2.5 font-mono-tabular font-medium">
                      <span
                        className={
                          c.origenSistema === 'SHOP' ? 'text-[#B54D32]' : 'text-[#2C4A3E]'
                        }
                      >
                        {c.origenSistema}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-[#545D57] max-w-[130px] truncate" title={c.canalComercial}>
                      {c.canalComercial}
                    </td>
                    <td className="px-3 py-2.5 text-[#545D57] max-w-[160px] truncate" title={`${c.pais} / ${c.regionProvincia}`}>
                      {c.pais} · {c.regionProvincia}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular">
                      {formatInteger(c.pedidosUnicos)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular">
                      {formatInteger(c.unidades)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular font-semibold">
                      {formatCurrency(c.facturacionNeta)}
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right font-mono-tabular font-semibold ${
                        c.margenBruto >= 0 ? 'text-[#2C4A3E]' : 'text-[#B54D32]'
                      }`}
                    >
                      {formatCurrency(c.margenBruto)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono-tabular">
                      {formatPercent(c.margenPorcentual)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="px-5 py-3 border-t border-[#ECE9E1] flex items-center justify-between text-xs text-[#545D57]">
            <span>
              Página {safePage} de {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1 rounded border border-[#D5D1C7] disabled:opacity-40 hover:bg-[#FAF9F5] cursor-pointer"
              >
                Anterior
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1 rounded border border-[#D5D1C7] disabled:opacity-40 hover:bg-[#FAF9F5] cursor-pointer"
              >
                Siguiente
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
