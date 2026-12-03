"use client";

import type { CSSProperties } from "react";
import { useTranslations } from "next-intl";
import { Banner } from "@/design-system";
import type { NetWorthSource } from "@/hooks/use-net-worth";

/**
 * REC-02: aviso discreto cuando el patrimonio se calculó sin alguna fuente
 * opcional (hoy solo inversiones). Es un `Banner status="warning"` — mismo
 * tinte que `NeedsFxBanner`, sin violeta ni acción: reintentar no cambia
 * nada que el usuario pueda decidir, y la app sigue usable debajo.
 */
export function NetWorthSourcesNotice({ sources, style }: { sources: readonly NetWorthSource[] | undefined; style?: CSSProperties | undefined }) {
  const t = useTranslations();
  if (!sources || sources.length === 0) return null;
  return (
    <>
      {sources.map((source) => (
        <Banner key={source} status="warning" message={t(`netWorthSources.${source}Unavailable`)} style={style} />
      ))}
    </>
  );
}
