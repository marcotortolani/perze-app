"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/design-system";

/**
 * #018 — aviso bajo el monto cuando la tasa mostrada es la "dólar tarjeta"
 * que el hogar ajustó ese día. Una línea + una acción de texto (44 px), sin
 * ícono ni color propio: no suma al presupuesto de ruido de la captura.
 * "Usar la habitual" vale solo para este movimiento.
 */
export function CardRateNotice({ onUseMarketRate }: { onUseMarketRate: () => void }) {
  const t = useTranslations();
  return (
    <div role="status" style={{ display: "flex", alignItems: "center", justifyContent: "center", flexWrap: "wrap", columnGap: 8 }}>
      {/* Sin `t-caption`: esa clase va en mayúsculas y esto es una frase. */}
      <span style={{ color: "var(--text-muted)", fontSize: 13 }}>{t("capture.cardRateForDay")}</span>
      <Button variant="ghost" size="sm" fullWidth={false} onClick={onUseMarketRate} style={{ fontSize: 13 }}>
        {t("capture.useMarketRate")}
      </Button>
    </div>
  );
}
