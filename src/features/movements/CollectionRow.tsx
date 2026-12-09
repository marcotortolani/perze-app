"use client";

import { useTranslations } from "next-intl";
import { TransactionRow } from "@/design-system";
import type { IconName } from "@/design-system/core/Icon";
import { formatAmountCompact } from "@/lib/money/format";
import { money } from "@/lib/money/money";
import { collectionTitle, type CollectionItem, type TxLike } from "./invoice-collection-rows";

/**
 * Qué monto muestra la fila (#122), explícito en cada consumidor:
 * - `own`: la parte propia, como un ingreso normal, con "de {total}" debajo. Vistas personales (Movimientos, home, buscador).
 * - `total`: lo que entró en la cuenta de cobro. Historial de una cuenta.
 */
export type CollectionAmountMode = "own" | "total";

export interface CollectionRowProps {
  collection: CollectionItem<TxLike>;
  amount: CollectionAmountMode;
  /** Nombre del cliente (tag de la pata `own`). */
  clientName?: string | undefined;
  accountName?: string | undefined;
  categoryLabel?: string | undefined;
  /** Reemplaza a "cuenta · categoría" (el historial de la cuenta muestra la fecha). */
  meta?: string | undefined;
  icon?: IconName | undefined;
  baseCurrency: string;
  privacy?: boolean | undefined;
  onClick?: (() => void) | undefined;
}

/**
 * #113 — la fila única de un cobro de factura: "Factura N · cliente" por el total que entró en la cuenta de
 * cobro (`amount="total"`) o por la parte propia (`amount="own"`, #122). Envuelve a `TransactionRow`; el desglose vive en el detalle. Sin cotización en alguna pata se marca
 * `noRate` y no se muestra un convertido (nunca se suma como 0).
 */
export function CollectionRow({ collection, amount, clientName, accountName, categoryLabel, meta: metaOverride, icon = "cart", baseCurrency, privacy = false, onClick }: CollectionRowProps) {
  const t = useTranslations();
  const meta = metaOverride ?? [accountName, categoryLabel].filter(Boolean).join(" · ");
  const isOwn = amount === "own";
  const secondary = isOwn
    ? t("transactions.collection.ofTotal", { total: formatAmountCompact(money(collection.total, collection.currencyCode), { showSign: false }) })
    : collection.currencyCode !== baseCurrency && collection.totalBase !== null && !collection.needsFx
      ? formatAmountCompact(money(collection.totalBase, baseCurrency), { showSign: false })
      : undefined;
  // Sin pata propia (100% socio/impuesto) la parte personal es 0: neutro, no un ingreso en aqua.
  const polarity = isOwn && collection.own === 0n ? "neutral" : "positive";
  return (
    <TransactionRow
      icon={icon}
      merchant={collectionTitle(collection.anchor.note, clientName, t("transactions.collection.bare"))}
      meta={meta || undefined}
      value={money(isOwn ? collection.own : collection.total, collection.currencyCode)}
      secondary={secondary}
      noRate={isOwn ? collection.ownNeedsFx : collection.needsFx}
      polarity={polarity}
      privacy={privacy}
      syncIssue={collection.syncState === "ok" ? undefined : collection.syncState}
      onClick={onClick}
    />
  );
}

/** Nombre del cliente de un cobro: el primer tag de su pata `own`. */
export function collectionClientName(collection: CollectionItem<TxLike>, tagNamesByTx: ReadonlyMap<string, string[]>): string | undefined {
  const ownLeg = collection.legs.find((leg) => leg.invoiceLeg === "own");
  return ownLeg ? tagNamesByTx.get(ownLeg.id)?.[0] : undefined;
}
