"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ListRow, Sheet } from "@/design-system";
import { useCurrentUserEmail } from "@/hooks/use-current-user";
import { isTestEnv, supabaseRefFromUrl } from "@/lib/env/perze-env";
import { APP_VERSION } from "@/lib/version";
import { env } from "@/env";

const TEST_ENV = isTestEnv(env.NEXT_PUBLIC_PERZE_ENV);

/**
 * #096 — franja del modo TEST. Va arriba, en el flujo (sticky, no fixed),
 * así que empuja el contenido en vez de taparlo. Respeta el safe area de
 * la PWA instalada. Con `NEXT_PUBLIC_PERZE_ENV` distinto de `dev` no se
 * renderiza nada. Convive con el modo demo: son señales distintas (con qué
 * base habla la app, y si son datos de ejemplo locales).
 */
export function TestModeBand() {
  if (!TEST_ENV) return null;
  return (
    <>
      <TestModeBandInner />
      <TestModeEdge />
    </>
  );
}

/**
 * Segundo detalle de la cinta: un filo de 6 px pegado al borde inferior del viewport (sobre el
 * indicador de inicio / debajo de la TabBar). Decorativo: `pointer-events: none` y `aria-hidden`,
 * así no tapa ni captura toques; no usa animación (nada que reducir).
 */
export function TestModeEdge() {
  return (
    <div
      aria-hidden="true"
      data-testid="test-mode-edge"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-[100]"
      style={{
        height: 6,
        background:
          "repeating-linear-gradient(135deg, var(--env-dev) 0 14px, var(--env-dev-ink) 14px 28px)",
      }}
    />
  );
}

function TestModeBandInner() {
  const t = useTranslations("testMode");
  const [open, setOpen] = useState(false);
  const email = useCurrentUserEmail();
  const ref = supabaseRefFromUrl(env.NEXT_PUBLIC_SUPABASE_URL);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t("bandAria")}
        className="sticky top-0 z-[100] flex w-full cursor-pointer items-end justify-center border-0 p-0"
        style={{
          minHeight: 24,
          paddingTop: "env(safe-area-inset-top)",
          background:
            "repeating-linear-gradient(135deg, var(--env-dev) 0 14px, var(--env-dev-ink) 14px 28px)",
        }}
      >
        <span
          className="my-1 rounded-chip px-2 font-semibold uppercase"
          style={{
            fontSize: 11,
            lineHeight: "16px",
            letterSpacing: ".08em",
            background: "var(--env-dev)",
            color: "var(--env-dev-ink)",
          }}
        >
          {t("band")}
        </span>
      </button>
      <Sheet open={open} title={t("sheetTitle")} onClose={() => setOpen(false)}>
        <ListRow variant="value" label={t("environment")} value={t("environmentValue")} />
        <ListRow variant="value" label={t("projectRef")} value={ref ?? "—"} />
        <ListRow variant="value" label={t("version")} value={`v${APP_VERSION}`} />
        <ListRow variant="value" label={t("user")} value={email ?? t("noUser")} />
        <p className="t-body" style={{ color: "var(--text-muted)", margin: "12px 4px 0" }}>
          {t("sheetNote")}
        </p>
      </Sheet>
    </>
  );
}
