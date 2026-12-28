"use client";

import { useTranslations } from "next-intl";
import * as m from "motion/react-m";
import { Banner } from "@/design-system";
import { AnimatedBanner, useMotionIntensity } from "@/components/motion";
import type { AccountRow } from "@/lib/db/schema";
import { formatAmount } from "@/lib/money/format";
import { money } from "@/lib/money/money";
import { resolveFundsActions, resolveFundsMessage, type FundsCheck } from "./insufficient-funds";

export interface FundsShortfallNoticeProps {
  /** `null` = el saldo alcanza (o no aplica): no se dibuja nada. */
  check: FundsCheck | null;
  /** Qué se está cargando: cambia cómo lo nombra el texto. */
  purpose: "expense" | "transfer" | "cardPayment";
  account: AccountRow | undefined;
  /** El monto se tipeó en otra moneda que la de la cuenta. */
  converted: boolean;
  /** PIN activo y bloqueado: sin cifras ni salidas que las insinúen. */
  locked: boolean;
  alternative: AccountRow | null;
  /** Sube cada vez que se toca un chip de categoría bloqueado: pulso + re-anuncio. */
  pulse: number;
  /** Salida para `unknownNoRate`: cargar la cotización que falta. */
  rateAction?: { label: string; onClick: () => void } | undefined;
  onAddIncome: () => void;
  /** Sin handler no se ofrece (un origen pasivo no se ajusta desde acá). */
  onAdjustBalance?: (() => void) | undefined;
  onUseAccount: (account: AccountRow) => void;
}

/**
 * #031 — aviso inline bajo el monto cuando la cuenta no cubre el movimiento.
 * Reemplaza a la línea crítica de antes: propone la salida (cargar ingreso,
 * ajustar saldo, usar otra cuenta) en vez de solo nombrar el problema. Tono
 * `warning`: es una guía, no un error de quien tipea.
 */
export function FundsShortfallNotice({ check, purpose, account, converted, locked, alternative, pulse, rateAction, onAddIncome, onAdjustBalance, onUseAccount }: FundsShortfallNoticeProps) {
  const t = useTranslations();
  const intensity = useMotionIntensity();
  const show = check !== null && !!account;

  let content = null;
  if (check && account) {
    const short = check.status === "short" ? check : null;
    const actions = resolveFundsActions({ locked, hasAlternative: alternative !== null, status: check.status });
    const key = resolveFundsMessage({ status: check.status, empty: short?.shortfall.isEmpty ?? false, converted, locked });
    const fmt = (amount: bigint) => formatAmount(money(amount, account.currencyCode), { showSign: false });
    const text = t(`capture.funds.${key}`, {
      purpose,
      account: account.name,
      available: fmt(short?.shortfall.available ?? 0n),
      shortfall: fmt(short?.shortfall.shortfall ?? 0n),
      debit: fmt(short?.debit ?? 0n),
    });
    const buttons: { label: string; onClick: () => void }[] = [];
    if (actions.setRate && rateAction) buttons.push(rateAction);
    if (actions.addIncome) buttons.push({ label: t("capture.funds.addIncome"), onClick: onAddIncome });
    if (actions.adjustBalance && onAdjustBalance) buttons.push({ label: t("capture.funds.adjustBalance"), onClick: onAdjustBalance });
    if (actions.useAccount && alternative) buttons.push({ label: t("capture.funds.useAccount", { account: alternative.name }), onClick: () => onUseAccount(alternative) });

    content = (
      <div style={{ position: "relative", borderRadius: "var(--radius-card)", overflow: "hidden" }}>
        <Banner
          status="warning"
          // `key` en el texto: remonta el mensaje dentro de la región
          // `role="status"` y el lector lo vuelve a leer en cada pulso aunque
          // no haya cambiado.
          message={<span key={pulse}>{text}</span>}
          actions={buttons}
          style={{ padding: "8px 12px", background: "color-mix(in srgb, var(--warning) 12%, transparent)" }}
        />
        {pulse > 0 && intensity !== "minimal" ? (
          // Pulso del tinte 12% → 24% → 12%: sin desplazamiento ni sacudida
          // (una sacudida lee como "error del usuario"). Reducida: 120 ms.
          <m.div
            key={pulse}
            aria-hidden
            initial={{ opacity: 0 }}
            animate={{ opacity: [0, 0.12, 0] }}
            transition={{ duration: intensity === "reduced" ? 0.12 : 0.24, ease: "easeOut" }}
            style={{ position: "absolute", inset: 0, background: "var(--warning)", pointerEvents: "none" }}
          />
        ) : null}
      </div>
    );
  }

  return <AnimatedBanner show={show}>{content}</AnimatedBanner>;
}
