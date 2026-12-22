"use client";

import { useDeferredValue, useMemo, useState, type CSSProperties } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Amount, Banner, Button, Card, EmptyState, ErrorState, ListRow, SectionGroup, Skeleton, SkeletonRow, StatusBadge, usePageHeader } from "@/design-system";
import { useAccounts } from "@/hooks/use-accounts";
import { useCurrentHousehold } from "@/hooks/use-current-household";
import { useInvoicePartners, useInvoiceSyncMap, useInvoices } from "@/hooks/use-invoices";
import { useQueryErrorState } from "@/hooks/use-query-error-state";
import { SPLIT_BREAKPOINT, WIDE_BREAKPOINT, useIsDesktop } from "@/hooks/use-is-desktop";
import { useScrollOverflow } from "@/hooks/use-scroll-overflow";
import { useTags } from "@/hooks/use-tags";
import { decimalSeparatorForLocale, formatNumericDate, type Locale } from "@/i18n/formatting";
import { todayIso } from "@/lib/dates/today";
import type { InvoiceRow } from "@/lib/db/schema";
import { formatAmount } from "@/lib/money/format";
import { money, type Money } from "@/lib/money/money";
import { usePendingMutations } from "@/lib/offline";
import { useDateFormatPreference } from "@/stores/format-preferences-store";
import { InvoicesControlBar } from "@/features/invoices/InvoicesControlBar";
import { daysSince, groupInvoices, liabilityRows, matchesInvoiceQuery, summarizePending, type InvoiceListContext } from "@/features/invoices/invoice-list";
import { useInvoiceListParams } from "@/features/invoices/use-invoice-list-params";
import { missingForIssue } from "@/features/invoices/invoice-math";
import { PayLiabilityButton } from "@/features/invoices/PayLiabilityButton";

/** Cuántas cobradas se muestran antes de "Ver todas". */
const COLLECTED_PREVIEW = 5;

export interface InvoicesListContentProps {
  /** Factura cuyo detalle se está viendo (`?invoice=` en la URL) — la resalta. La pasa siempre `page.tsx`. */
  activeId?: string | undefined;
  /** `false` cuando el detalle está abierto en el split de desktop: el header lo registra el contenedor
   *  (`DetailHeaderBridge`) y la lista no lo pisa. Sin esto gana el último que re-renderiza (#080). */
  headerEnabled?: boolean;
}

/**
 * M1 — lista de Facturación. Héroe "pendiente de cobro" (C18: sin convertir monedas), el IVA de lo emitido
 * todavía sin cobrar, "A pagar" (solo con saldo) en una Card propia debajo del héroe, y las secciones Borradores · Pendientes · Cobradas · Anuladas.
 * Arriba van el buscador y el orden (`?q=`, `?sort=`, #109): con búsqueda activa se ocultan el héroe y "A pagar" y las secciones
 * muestran solo lo que coincide. Abrir una factura es `push` de `?invoice=<id>` conservando los demás params; la lista no se desmonta.
 */
export function InvoicesListContent({ activeId, headerEnabled = true }: InvoicesListContentProps) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const router = useRouter();
  // Pantalla de módulo que se entra desde Más: con flecha atrás y sin tab bar, igual que metas y deudas.
  usePageHeader({ title: t("invoicing.list.title"), onBack: () => router.back(), backLabel: t("ds.appHeader.back") }, { enabled: headerEnabled });
  const searchParams = useSearchParams();
  const dateFormat = useDateFormatPreference();
  const { ref: scrollerRef, overflowing } = useScrollOverflow<HTMLDivElement>();
  const { data: household } = useCurrentHousehold();
  const invoicesQuery = useInvoices(household?.id);
  const { data: invoices } = invoicesQuery;
  const { data: accounts = [] } = useAccounts(household?.id);
  const { data: partners = [] } = useInvoicePartners(household?.id, true);
  const { data: tags = [] } = useTags(household?.id);
  const pending = usePendingMutations();
  const { data: syncMap = {} } = useInvoiceSyncMap();
  const isSplit = useIsDesktop(SPLIT_BREAKPOINT);
  const isDesktop = useIsDesktop();
  // #135 — entre 1024 y 1279 la columna de lista mide 376px: "Pagar" al lado cortaba el título del pasivo.
  const isWide = useIsDesktop(WIDE_BREAKPOINT);
  const errorState = useQueryErrorState(invoicesQuery, { what: t("invoicing.list.errorWhat"), next: t("invoicing.list.errorNext") });
  const [showAllCollected, setShowAllCollected] = useState(false);
  const [showVoided, setShowVoided] = useState(false);

  const { query, setQuery, sort, setSort } = useInvoiceListParams();
  const deferredQuery = useDeferredValue(query);
  const searching = deferredQuery.trim() !== "";
  const baseCurrency = household?.baseCurrency ?? "";
  // El importe tipeado se lee con el separador del ajuste de formato (no solo del idioma).
  const decimalIsDot = decimalSeparatorForLocale(locale) === ".";
  const listCtx = useMemo<InvoiceListContext>(() => {
    const names = new Map(tags.map((tag) => [tag.id, tag.name]));
    return {
      collator: new Intl.Collator(locale, { numeric: true, sensitivity: "base" }),
      clientName: (i) => (i.clientTagId ? (names.get(i.clientTagId) ?? null) : null),
      baseCurrency,
      numberLocale: decimalIsDot ? "en-US" : "es-UY",
    };
  }, [tags, locale, baseCurrency, decimalIsDot]);
  const allGroups = useMemo(() => groupInvoices(invoices ?? [], sort, listCtx), [invoices, sort, listCtx]);
  // Con búsqueda activa cada sección muestra solo lo que coincide (el orden elegido se conserva).
  const groups = useMemo(() => {
    if (!searching) return allGroups;
    const keep = (rows: typeof allGroups.drafts) => rows.filter((i) => matchesInvoiceQuery(i, deferredQuery, listCtx));
    return { drafts: keep(allGroups.drafts), pending: keep(allGroups.pending), collected: keep(allGroups.collected), voided: keep(allGroups.voided) };
  }, [allGroups, searching, deferredQuery, listCtx]);
  const noMatches = groups.drafts.length + groups.pending.length + groups.collected.length + groups.voided.length === 0;
  const summary = useMemo(() => summarizePending(groups.pending, baseCurrency), [groups.pending, baseCurrency]);
  const liabilities = useMemo(() => (household ? liabilityRows(accounts, partners, household.id) : []), [accounts, partners, household]);

  if (!household || invoicesQuery.isLoading) {
    return (
      <div className="flex flex-col gap-1 pt-4">
        <div className="mb-4"><Skeleton width={160} height={40} /></div>
        <SkeletonRow />
        <SkeletonRow />
        <SkeletonRow />
      </div>
    );
  }
  if (errorState) return <ErrorState {...errorState} />;

  const goNew = () => router.push("/invoices/new");
  const open = (id: string) => {
    const params = new URLSearchParams(searchParams);
    params.set("invoice", id);
    router.push(`/invoices?${params.toString()}`, { scroll: false });
  };

  if ((invoices ?? []).filter((i) => i.deletedAt === null).length === 0) {
    return <EmptyState message={t("invoicing.list.empty")} actionLabel={t("invoicing.list.newInvoice")} onAction={goNew} />;
  }

  const today = todayIso();
  const list = new Intl.ListFormat(locale, { style: "long", type: "conjunction" });
  const fmt = (m: Money) => formatAmount(m, { showSign: false });
  const clientName = (i: InvoiceRow) => tags.find((tag) => tag.id === i.clientTagId)?.name ?? t("invoicing.list.noClient");
  const dayLabel = (iso: string) => formatNumericDate(locale, new Date(`${iso}T12:00:00`), dateFormat);
  const instantLabel = (iso: string) => formatNumericDate(locale, new Date(iso), dateFormat);
  const title = (i: InvoiceRow) => (i.number && i.number.trim() !== "" ? t("invoicing.list.invoiceTitle", { number: i.number.trim() }) : t("invoicing.list.noNumber"));
  const amountOf = (i: InvoiceRow, value: bigint | null) => (value !== null && i.currencyCode !== null ? <Amount value={money(value, i.currencyCode)} size="label" showSign={false} polarity="neutral" tabular /> : undefined);

  // C06 — "falta sincronizar" / "no se pudo sincronizar" al final del meta, desde el outbox.
  const withSync = (i: InvoiceRow, meta: string) => {
    const state = syncMap[i.id];
    return state === "syncing" ? `${meta} · ${t("invoicing.list.syncPending")}` : state === "attention" ? `${meta} · ${t("invoicing.list.syncAttention")}` : meta;
  };
  // M3 — la antigüedad de una pendiente sale por `StatusBadge`: el umbral de escalamiento vive ahí, no acá.
  const ageBadge = (i: InvoiceRow) => {
    const days = i.status === "issued" && i.issuedOn ? daysSince(i.issuedOn, today) : 0;
    return days >= 1 ? (
      <div className="pb-2 pl-4">
        <StatusBadge status="neutral" ageDays={days} icon="clock">{t("invoicing.detail.badgePendingAge", { days })}</StatusBadge>
      </div>
    ) : null;
  };
  const row = (i: InvoiceRow, meta: string, value: bigint | null) => (
    <div key={i.id} className={i.id === activeId ? "row-selected-bleed" : undefined} {...(i.id === activeId ? { "aria-current": true as const } : {})}>
      <ListRow label={title(i)} meta={withSync(i, meta)} value={amountOf(i, value)} variant="value" chevron onClick={() => open(i.id)} />
      {ageBadge(i)}
    </div>
  );

  const draftMeta = (i: InvoiceRow) => {
    const missing = missingForIssue({ number: i.number, clientTagId: i.clientTagId, issuedOn: i.issuedOn, accountId: i.accountId, netAmount: i.netAmount, taxRateBps: i.taxRateBps, partnerId: i.partnerId, partnerShareBps: i.partnerShareBps });
    const fields = list.format(missing.map((m) => t(`invoicing.form.missing.${m}`)));
    return `${clientName(i)} · ${t("invoicing.list.draftMissing", { fields })}`;
  };
  const pendingMeta = (i: InvoiceRow) => {
    const date = i.issuedOn ? dayLabel(i.issuedOn) : "";
    return t("invoicing.list.pendingMeta", { client: clientName(i), date });
  };

  const collectedShown = showAllCollected || searching ? groups.collected : groups.collected.slice(0, COLLECTED_PREVIEW);
  const liabilityLabel = (r: (typeof liabilities)[number]) => (r.kind === "tax" ? t("invoicing.list.liabilityTax") : r.kind === "partner" ? t("invoicing.list.liabilityPartner", { name: r.partnerName ?? "" }) : t("invoicing.list.liabilityOther", { name: r.account.name }));
  const liabilityMeta = (r: (typeof liabilities)[number]) => (r.credit > 0n ? t("invoicing.list.liabilityCreditMeta") : r.kind === "tax" ? t("invoicing.list.liabilityTaxMeta") : r.kind === "partner" ? t("invoicing.list.liabilityPartnerMeta") : undefined);

  const topControls = (
    <>
      {pending && pending > 0 ? <Banner status="offline" pending={pending} style={{ margin: "0 calc(-1 * var(--screen-padding)) 12px", borderRadius: 0, flexShrink: 0 }} /> : null}
      <InvoicesControlBar query={query} onQueryChange={setQuery} sort={sort} onSortChange={setSort} />
    </>
  );

  return (
    <div className="scroll-fade-bottom flex h-full min-h-0 flex-col" data-scroll-overflow={overflowing} style={{ "--scroll-fade-inset-right": "8px" } as CSSProperties}>
      {isDesktop ? topControls : null}

      {/* #120: el scroller llega hasta el borde (la lista pasa por detrás de las barras); en mobile el banner y el buscador van adentro. */}
      <div ref={scrollerRef} className="scroll-bleed-x scroll-gutter-right flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overflow-x-hidden overscroll-contain pb-[calc(var(--chrome-bottom)_+_7rem)] lg:pb-6" style={{ paddingTop: isDesktop ? 16 : "var(--chrome-top)" }}>
        {!isDesktop ? topControls : null}
        {searching && noMatches ? <EmptyState message={t("invoicing.list.search.noResults")} actionLabel={t("invoicing.list.search.clear")} onAction={() => setQuery("")} /> : null}

        {summary && !searching ? (
          <div className="flex shrink-0 flex-col items-center gap-1 text-center">
            <span className="t-label text-text-muted">{t("invoicing.list.pendingHero")}</span>
            <Amount value={summary.hero} size="hero" fit showSign={false} polarity="neutral" />
            <span className="t-label text-text-secondary">{t("invoicing.list.pendingCount", { count: summary.count })}</span>
            {summary.others.length > 0 ? <span className="t-label text-text-secondary">{t("invoicing.list.pendingOthers", { amounts: list.format(summary.others.map(fmt)), count: summary.others.length })}</span> : null}
            {summary.tax.length > 0 ? <span className="t-label text-text-muted">{t("invoicing.list.taxPending", { amounts: list.format(summary.tax.map(fmt)) })}</span> : null}
          </div>
        ) : null}

        {liabilities.length > 0 && !searching ? (
          // #108 — lo que se debe es un bloque aparte de las facturas: Card de superficie, sin borde, justo debajo del héroe.
          <Card surface={2} padding={16} className="shrink-0">
            <SectionGroup headerLevel="label" label={t("invoicing.list.sections.payable")} count={liabilities.length}>
              {liabilities.map((r) => (
                // La fila lleva al historial del pasivo (M5); "Pagar" abre el sheet M4 sin salir de la lista.
                // Debajo de 1280 (#135) el botón va debajo, en su propia fila, para que el título y el subtítulo usen todo el ancho.
              <div key={r.account.id} className={isWide ? "flex items-center gap-2" : "flex flex-col gap-1"}>
                <div className="min-w-0 flex-1">
                  <ListRow label={liabilityLabel(r)} meta={liabilityMeta(r)} value={<Amount value={money(r.credit > 0n ? r.credit : r.owed, r.account.currencyCode)} size="label" showSign={false} polarity="neutral" tabular />} variant="value" chevron onClick={() => router.push(`/accounts?account=${r.account.id}`)} />
                </div>
                <div className="shrink-0">
                  <PayLiabilityButton account={r.account} variant="secondary" size={isWide ? "sm" : "md"} fullWidth={!isWide} />
                </div>
              </div>
            ))}
            </SectionGroup>
          </Card>
        ) : null}

        {groups.drafts.length > 0 ? <SectionGroup headerLevel="label" label={t("invoicing.list.sections.drafts")} count={groups.drafts.length}>{groups.drafts.map((i) => row(i, draftMeta(i), i.netAmount))}</SectionGroup> : null}
        {groups.pending.length > 0 ? <SectionGroup headerLevel="label" label={t("invoicing.list.sections.pending")} count={groups.pending.length}>{groups.pending.map((i) => row(i, pendingMeta(i), i.totalAmount))}</SectionGroup> : null}

        {groups.collected.length > 0 ? (
          <SectionGroup headerLevel="label"
            label={t("invoicing.list.sections.collected")}
            count={groups.collected.length}
            {...(groups.collected.length > COLLECTED_PREVIEW && !showAllCollected && !searching ? { onSeeAll: () => setShowAllCollected(true), seeAllLabel: t("invoicing.list.seeAll") } : {})}
          >
            {collectedShown.map((i) => row(i, t("invoicing.list.collectedMeta", { client: clientName(i), date: i.collectedAt ? instantLabel(i.collectedAt) : "" }), i.totalAmount))}
          </SectionGroup>
        ) : null}

        {groups.voided.length > 0 ? (
          <SectionGroup headerLevel="label" label={t("invoicing.list.sections.voided")} count={groups.voided.length} {...(!showVoided && !searching ? { onSeeAll: () => setShowVoided(true), seeAllLabel: t("invoicing.list.expand") } : {})}>
            {showVoided || searching ? groups.voided.map((i) => row(i, t("invoicing.list.voidedMeta", { client: clientName(i), date: i.issuedOn ? dayLabel(i.issuedOn) : "" }), i.totalAmount)) : null}
          </SectionGroup>
        ) : null}
      </div>

      {/* #111/#120 — mobile: el botón va absoluto al pie (el scroller llega al borde y pasa por detrás) y sube `--chrome-bottom` sobre el tab bar. <main> no reserva la banda de despeje del FAB. El FAB del tab bar sube
          18px sobre el borde (`translateY(-18px)`), así que en mobile el botón se separa 18px + 8px de aire y no más. */}
      <div className="chrome-follow-bottom absolute inset-x-0 bottom-0 pb-[26px] pt-2 [--follow-gap:26px] lg:static lg:shrink-0 lg:pb-4">
        {/* Un solo violeta: en desktop, con el detalle abierto el primario es "Se cobró" y esta baja a secundaria. */}
        <Button size="lg" variant={isSplit && activeId ? "secondary" : "primary"} onClick={goNew}>
          {t("invoicing.list.newInvoice")}
        </Button>
      </div>
    </div>
  );
}
