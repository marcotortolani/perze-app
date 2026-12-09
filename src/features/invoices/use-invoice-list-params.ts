"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { parseInvoiceSort, serializeInvoiceSort, type InvoiceSort } from "./invoice-list";

/**
 * Buscador y orden de `/invoices` ↔ search params (`q`, `sort`). Mismo patrón que `use-admin-users-filters.ts`:
 * en la URL, así que sobreviven al recargar y abrir una factura (`?invoice=`) los conserva.
 *
 * `q` es la excepción: el input no se controla desde `searchParams` (un round-trip del router por tecla haría saltar
 * el cursor). Se hidrata una vez y escribe la URL con debounce de 300 ms; lo que filtra es el valor local, diferido
 * con `useDeferredValue` en el consumidor. Todo con `replace`: solo `?invoice=` usa `push`, para que el back no
 * recorra cada tecla tipeada.
 */
export function useInvoiceListParams() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [query, setQuery] = useState(() => searchParams.get("q") ?? "");
  const sort = parseInvoiceSort(searchParams.get("sort"));

  // El debounce y los setters leen los params vigentes, no los del render que los creó: si entre tanto se abrió
  // una factura, pisarla con una URL vieja la cerraría.
  const paramsRef = useRef(searchParams);
  useEffect(() => {
    paramsRef.current = searchParams;
  });

  const replaceParams = useCallback(
    (patch: Record<string, string | null>) => {
      const next = new URLSearchParams(paramsRef.current);
      for (const [key, value] of Object.entries(patch)) {
        if (value === null || value === "") next.delete(key);
        else next.set(key, value);
      }
      const qs = next.toString();
      router.replace(qs ? `?${qs}` : "?", { scroll: false });
    },
    [router],
  );

  useEffect(() => {
    if ((paramsRef.current.get("q") ?? "") === query) return;
    const id = setTimeout(() => replaceParams({ q: query || null }), 300);
    return () => clearTimeout(id);
  }, [query, replaceParams]);

  const setSort = useCallback((next: InvoiceSort) => replaceParams({ sort: serializeInvoiceSort(next) }), [replaceParams]);
  const clearQuery = useCallback(() => {
    setQuery("");
    replaceParams({ q: null });
  }, [replaceParams]);

  return { query, setQuery, clearQuery, sort, setSort };
}
