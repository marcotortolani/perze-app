"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Input, ListRow, Sheet } from "@/design-system";
import { COUNTRIES, countryDisplayName } from "@/lib/reference/countries-currencies";
import { normalize } from "@/lib/search/rank";

/**
 * Sheet de selección de país sobre la cobertura ISO completa (~240) con
 * buscador — nombres localizados por `Intl.DisplayNames`. Lo usan el
 * perfil y el alta/edición de cuenta; el onboarding (A4) mantiene su lista
 * de `OptionCard` propia porque ahí el país es el contenido principal de
 * la pantalla, no un campo.
 */
export function CountryCatalogSheet({
  open,
  title,
  selectedCode,
  disabled = false,
  onSelect,
  onClose,
}: {
  open: boolean;
  title: string;
  selectedCode?: string | null | undefined;
  disabled?: boolean;
  onSelect: (code: string) => void;
  onClose: () => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const [query, setQuery] = useState("");

  const named = useMemo(() => {
    const list = COUNTRIES.map((c) => ({ code: c.code, name: countryDisplayName(c.code, locale) }));
    list.sort((a, b) => a.name.localeCompare(b.name, locale));
    return list;
  }, [locale]);
  const needle = normalize(query);
  const visible = needle === "" ? named : named.filter((c) => normalize(c.name).includes(needle) || normalize(c.code).includes(needle));

  return (
    <Sheet open={open} title={title} onClose={onClose} height={560}>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <Input placeholder={t("reference.searchCountry")} value={query} onChange={(e) => setQuery(e.target.value)} maxLength={60} />
        <div style={{ display: "flex", flexDirection: "column" }}>
          {visible.map((c) => (
            <ListRow
              key={c.code}
              label={c.name}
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
