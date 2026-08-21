"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Input, ListRow, Sheet } from "@/design-system";
import { currencyDisplayName } from "@/lib/reference/countries-currencies";
import { normalize } from "@/lib/search/rank";

/**
 * Sheet de catálogo completo de monedas (~160 tras el seed mundial de
 * `20260822090100`) con buscador — nombre localizado por
 * `Intl.DisplayNames` con el `name` del catálogo como fallback (monedas
 * custom/cripto que Intl no conoce). Lo usan el onboarding (A4, moneda
 * aparte del país) y Ajustes (moneda base del household) — antes Ajustes
 * listaba solo las 7 monedas estáticas aunque el catálogo tuviera más.
 */
export function CurrencyCatalogSheet({
  open,
  title,
  hint,
  currencies,
  selectedCode,
  disabled = false,
  onSelect,
  onClose,
}: {
  open: boolean;
  title: string;
  hint?: string;
  currencies: Array<{ code: string; name: string }>;
  selectedCode: string;
  disabled?: boolean;
  onSelect: (code: string) => void;
  onClose: () => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const [query, setQuery] = useState("");

  const named = useMemo(() => {
    const list = currencies.map((c) => ({ code: c.code, name: currencyDisplayName(c.code, locale, c.name) }));
    list.sort((a, b) => a.name.localeCompare(b.name, locale));
    return list;
  }, [currencies, locale]);
  const needle = normalize(query);
  const visible = needle === "" ? named : named.filter((c) => normalize(c.name).includes(needle) || normalize(c.code).includes(needle));

  return (
    <Sheet open={open} title={title} onClose={onClose} height={560}>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {hint ? (
          <p className="t-body" style={{ margin: 0, color: "var(--text-secondary)" }}>
            {hint}
          </p>
        ) : null}
        <Input placeholder={t("reference.searchCurrency")} value={query} onChange={(e) => setQuery(e.target.value)} maxLength={40} />
        <div style={{ display: "flex", flexDirection: "column" }}>
          {visible.map((c) => (
            <ListRow
              key={c.code}
              label={c.name}
              meta={c.code}
              variant="value"
              value={c.code === selectedCode ? "✓" : undefined}
              disabled={disabled}
              onClick={() => onSelect(c.code)}
            />
          ))}
          {visible.length === 0 ? (
            <p className="t-body" style={{ color: "var(--text-muted)", textAlign: "center", margin: 0 }}>
              {t("capture.category.noResults")}
            </p>
          ) : null}
        </div>
      </div>
    </Sheet>
  );
}
