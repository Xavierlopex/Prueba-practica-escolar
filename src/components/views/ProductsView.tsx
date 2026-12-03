import React, { useMemo, useState } from 'react';
import { ArrowDownUp, Search } from 'lucide-react';
import { VentaIntegradaRow } from '../../types/bigquery';
import { computeProductRows, ProductSummary } from '../../utils/analytics';
import {
  formatCurrency,
  formatInteger,
  formatPercent,
} from '../../utils/format';
import { HorizontalBarList } from '../Charts';

interface ProductsViewProps {
  rows: VentaIntegradaRow[];
}

type ProductSortKey =
  | 'nombreProducto'
  | 'origenSistema'
  | 'unidades'
  | 'facturacionNeta'
  | 'costeTotal'
  | 'margenBruto'
  | 'margenPorcentual'
  | 'precioUnitarioPonderado'
  | 'costeUnitarioPonderado';

const PAGE_SIZE = 25;

export const ProductsView: React.FC<ProductsViewProps> = ({ rows }) => {
  const [localSearch, setLocalSearch] = useState('');
  const [sortKey, setSortKey] = useState<ProductSortKey>('facturacionNeta');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  const products = useMemo(() => computeProductRows(rows), [rows]);

  const filteredProducts = useMemo(() => {
    const q = localSearch.trim().toLowerCase();
    const list = q
      ? products.filter((p) =>
          [
            p.nombreProducto,
            p.codigoProductoComun,
            p.codigoProductoOrigen,
            p.origenSistema,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase()
            .includes(q)
        )
      : products;

    return [...list].sort((a: ProductSummary, b: ProductSummary) => {
      let cmp = 0;
      if (sortKey === 'nombreProducto' || sortKey === 'origenSistema') {
        cmp = a[sortKey].localeCompare(b[sortKey], 'es');
      } else {
        const av = a[sortKey] ?? -Infinity;
        const bv = b[sortKey] ?? -Infinity;
        cmp = av - bv;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [products, localSearch, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filteredProducts.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  const toggleSort = (key: ProductSortKey) => {
    setPage(1);
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'nombreProducto' ? 'asc' : 'desc');
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Products Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-[#E2DFD5] rounded-lg p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-[#1A211D]">
              Top 10 referencias por facturación neta
            </h3>
            <p className="text-xs text-[#6B736E]">
              Desglose por producto y origen de sistema
            </p>
          </div>
          <HorizontalBarList
            items={products.slice(0, 10).map((p) => ({
              label: p.nombreProducto,
              secondary: `${p.origenSistema} · ${p.codigoProductoComun ?? p.codigoProductoOrigen ?? 'S/C'}`,
              value: p.facturacionNeta,
              formattedValue: formatCurrency(p.facturacionNeta),
              extraText: `${formatInteger(p.unidades)} uds.`,
              accent: p.origenSistema === 'SHOP' ? 'terracotta' : 'olive',
            }))}
          />
        </div>

        <div className="bg-white border border-[#E2DFD5] rounded-lg p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-[#1A211D]">
              Top 10 referencias por unidades vendidas
            </h3>
            <p className="text-xs text-[#6B736E]">
              Rotación física y margen porcentual agregado
            </p>
          </div>
          <HorizontalBarList
            items={[...products]
              .sort((a, b) => b.unidades - a.unidades)
              .slice(0, 10)
              .map((p) => ({
                label: p.nombreProducto,
                secondary: p.origenSistema,
                value: p.unidades,
                formattedValue: `${formatInteger(p.unidades)} uds.`,
                extraText: formatPercent(p.margenPorcentual),
                accent: p.origenSistema === 'SHOP' ? 'terracotta' : 'olive',
              }))}
          />
        </div>
      </div>

      {/* Product Analytical Table */}
      <div className="bg-white border border-[#E2DFD5] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#ECE9E1] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#1A211D]">
              Rendimiento y precios unitarios por producto ({formatInteger(filteredProducts.length)})
            </h3>
            <p className="text-[11px] text-[#6B736E]">
              Incluye código común, código origen, precio unitario medio ponderado y coste unitario medio ponderado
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
              placeholder="Buscar producto o código..."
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
                    onClick={() => toggleSort('nombreProducto')}
                    className="inline-flex items-center gap-1 hover:text-[#1A211D] cursor-pointer"
                  >
                    <span>Producto</span>
                    <ArrowDownUp className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="text-left font-medium px-3 py-2.5">Cód. común / origen</th>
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
                <th className="text-right font-medium px-3 py-2.5">
                  <button
                    type="button"
                    onClick={() => toggleSort('unidades')}
                    className="inline-flex items-center gap-1 hover:text-[#1A211D] cursor-pointer"
                  >
                    <span>Uds.</span>
                    <ArrowDownUp className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="text-right font-medium px-3 py-2.5">
                  <button
                    type="button"
                    onClick={() => toggleSort('precioUnitarioPonderado')}
                    className="inline-flex items-center gap-1 hover:text-[#1A211D] cursor-pointer"
                  >
                    <span>Precio ud.</span>
                    <ArrowDownUp className="w-3 h-3 opacity-60" />
                  </button>
                </th>
                <th className="text-right font-medium px-3 py-2.5">
                  <button
                    type="button"
                    onClick={() => toggleSort('costeUnitarioPonderado')}
                    className="inline-flex items-center gap-1 hover:text-[#1A211D] cursor-pointer"
                  >
                    <span>Coste ud.</span>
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
                    onClick={() => toggleSort('costeTotal')}
                    className="inline-flex items-center gap-1 hover:text-[#1A211D] cursor-pointer"
                  >
                    <span>Coste total</span>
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
                    No se encontraron productos para los filtros activos.
                  </td>
                </tr>
              ) : (
                pageItems.map((p) => (
                  <tr key={p.compositeKey} className="hover:bg-[#FAF9F5]">
                    <td className="px-4 py-2.5 max-w-[230px]">
                      <div className="font-medium text-[#1A211D] truncate" title={p.nombreProducto}>
                        {p.nombreProducto}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-mono-tabular text-[#545D57] whitespace-nowrap">
                      <div>{p.codigoProductoComun ?? 'Sin cód. común'}</div>
                      <div className="text-[11px] text-[#6B736E]">
                        Orig: {p.codigoProductoOrigen ?? '—'}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-mono-tabular font-medium">
                      <span
                        className={
                          p.origenSistema === 'SHOP' ? 'text-[#B54D32]' : 'text-[#2C4A3E]'
                        }
                      >
                        {p.origenSistema}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular">
                      {formatInteger(p.unidades)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular">
                      <div>{formatCurrency(p.precioUnitarioPonderado)}</div>
                      {p.precioUnitarioMin !== null &&
                        p.precioUnitarioMax !== null &&
                        p.precioUnitarioMin !== p.precioUnitarioMax && (
                          <div className="text-[10px] text-[#6B736E]">
                            {formatCurrency(p.precioUnitarioMin)}–{formatCurrency(p.precioUnitarioMax)}
                          </div>
                        )}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular text-[#545D57]">
                      <div>{formatCurrency(p.costeUnitarioPonderado)}</div>
                      {p.costeUnitarioMin !== null &&
                        p.costeUnitarioMax !== null &&
                        p.costeUnitarioMin !== p.costeUnitarioMax && (
                          <div className="text-[10px] text-[#6B736E]">
                            {formatCurrency(p.costeUnitarioMin)}–{formatCurrency(p.costeUnitarioMax)}
                          </div>
                        )}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular font-semibold">
                      {formatCurrency(p.facturacionNeta)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular text-[#545D57]">
                      {formatCurrency(p.costeTotal)}
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right font-mono-tabular font-semibold ${
                        p.margenBruto >= 0 ? 'text-[#2C4A3E]' : 'text-[#B54D32]'
                      }`}
                    >
                      {formatCurrency(p.margenBruto)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono-tabular">
                      {formatPercent(p.margenPorcentual)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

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
