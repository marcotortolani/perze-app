"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { toast } from "sonner";
import { useLocale, useTranslations } from "next-intl";
import { Button, EmptyState, StatusBadge, usePageHeader } from "@/design-system";
import { getDb } from "@/lib/db/client";
import { outbox } from "@/lib/offline/outbox";
import { isOrphanedEntry } from "@/lib/offline/orphan-entry";
import { discardOutboxEntry, undoDiscardOutboxEntry } from "@/lib/offline/outbox-actions";
import type { OutboxEntryRow, OutboxStatus } from "@/lib/db/schema";
import { useCurrentHousehold } from "@/hooks/use-current-household";
import { useConflicts } from "@/hooks/use-conflicts";
import { useCategories } from "@/hooks/use-categories";
import { useCategoryLabel } from "@/hooks/use-category-label";
import { useQueryClient } from "@tanstack/react-query";
import { invoiceInvalidationKeys } from "@/features/invoices/invoice-invalidation";
import { useInvalidateAfterTransactionWrite } from "@/hooks/use-transactions";
import { InvoicingConflictError, summarizeInvoiceConflictSide } from "@/features/invoices/invoice-conflicts";
import { invoiceErrorKey } from "@/features/invoices/invoice-errors";
import { conflictsRepo } from "@/lib/repos/conflicts-repo";
import type { ConflictRecordRow } from "@/lib/db/schema";
import { formatAmountCompact } from "@/lib/money/format";
import { money } from "@/lib/money/money";
import { formatNumericDate, formatTimeOfDay, type Locale } from "@/i18n/formatting";
import { useDateFormatPreference } from "@/stores/format-preferences-store";

const BADGE_STATUS: Record<OutboxStatus, "neutral" | "warning" | "critical"> = {
  pending: "neutral",
  syncing: "neutral",
  failed: "warning",
  conflict: "warning",
  dead: "critical",
};

function summarize(payload: Record<string, unknown>, categoryLabel: (id: string | null) => string): { amount: string; category: string; note: string } {
  const amount = payload.amount !== undefined ? (typeof payload.amount === "bigint" ? payload.amount : BigInt(payload.amount as string)) : 0n;
  const currency = (payload.currencyCode ?? payload.currency_code ?? "UYU") as string;
  const categoryId = (payload.categoryId ?? payload.category_id ?? null) as string | null;
  const note = (payload.note ?? "") as string;
  return { amount: formatAmountCompact(money(amount, currency), { showSign: false }), category: categoryLabel(categoryId), note };
}

/**
 * Sync unificada — antes dos pantallas separadas (Conflictos y Estado de
 * sincronización), reagrupadas por decisión de producto en una sola con
 * dos secciones apiladas: conflictos pendientes arriba (solo si hay), el
 * diagnóstico del outbox siempre abajo. Sin tabs — todo visible en un
 * scroll, porque un conflicto sin resolver es lo más urgente de la
 * pantalla y no debe quedar detrás de un tap extra.
 */
export default function SyncPage() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const dateFormat = useDateFormatPreference();
  const router = useRouter();
  const { data: household } = useCurrentHousehold();
  const { conflicts, refresh } = useConflicts(household?.id);
  const { data: categories = [] } = useCategories(household?.id);
  const categoryLabel = useCategoryLabel();
  const invalidateTransactions = useInvalidateAfterTransactionWrite(household?.id);
  const queryClient = useQueryClient();
  // Directo con las keys puras: `useInvalidateInvoices` vive en `use-invoices`, que arrastra el repo de Facturación con el módulo apagado.
  const invalidateInvoices = () => {
    if (!household) return;
    for (const queryKey of invoiceInvalidationKeys(household.id)) queryClient.invalidateQueries({ queryKey, refetchType: "all" });
  };
  const [resolving, setResolving] = useState<string | null>(null);
  const [retrying, setRetrying] = useState<number | null>(null);
  const [retryingAll, setRetryingAll] = useState(false);
  const [discarding, setDiscarding] = useState<number | null>(null);
  usePageHeader({ title: t("syncDiagnosticsPage.title"), onBack: () => router.back(), backLabel: t("ds.appHeader.back") });

  /** Una versión de un conflicto de Facturación: título y monto/estado en vez del "movimiento de 0" que `summarize` armaría. */
  const summarizeInvoiceSide = (table: "invoices" | "invoice_partners", payload: Record<string, unknown>) => {
    const side = summarizeInvoiceConflictSide(table, payload);
    const title = table === "invoice_partners" ? (side.title ? t("invoicing.conflict.partnerTitle", { name: side.title }) : t("invoicing.conflict.partnerNoName")) : side.title ? t("invoicing.list.invoiceTitle", { number: side.title }) : t("invoicing.list.noNumber");
    const amount = side.total !== null && side.currency !== null ? formatAmountCompact(money(side.total, side.currency), { showSign: false }) : "";
    const status = side.status === "draft" || side.status === "issued" || side.status === "collected" || side.status === "void" ? t(`invoicing.conflict.status.${side.status}`) : "";
    return { title, amount, status };
  };

  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const labelFor = (id: string | null) => (id && categoryById.has(id) ? categoryLabel(categoryById.get(id)!) : t("conflictsPage.noCategory"));

  const entries = useLiveQuery(() => getDb().outbox.toCollection().toArray(), []);
  const deadCount = entries?.filter((e) => e.status === "dead").length ?? 0;
  // #061 (D2): entradas terminales de filas que ya no existen — solo Descartar.
  const orphanIds = useLiveQuery(async () => {
    const all = await getDb().outbox.toCollection().toArray();
    const flags = await Promise.all(all.map(async (e) => ((await isOrphanedEntry(e)) ? e.id : undefined)));
    return new Set(flags.filter((id): id is number => id !== undefined));
  }, []);

  const handleResolveConflict = async (conflict: ConflictRecordRow, keep: "local" | "server") => {
    if (resolving) return;
    setResolving(conflict.id);
    try {
      if (keep === "local") await conflictsRepo.keepLocal(conflict);
      else await conflictsRepo.keepServer(conflict);
      invalidateTransactions();
      // Un conflicto de factura cambia la fila de la factura y el detalle que la muestra.
      invalidateInvoices();
      await refresh();
      toast(t("conflictsPage.resolved"));
    } catch (e) {
      // M1/B4 de Facturación: el conflicto se bloquea con un motivo que la persona puede leer.
      const key = e instanceof InvoicingConflictError ? invoiceErrorKey(e) : null;
      if (key !== null) toast(t(`invoicing.errors.${key}`));
      else throw e;
    } finally {
      setResolving(null);
    }
  };

  const handleRetry = async (entry: OutboxEntryRow) => {
    if (retrying !== null || entry.id === undefined) return;
    setRetrying(entry.id);
    try {
      await outbox.retry(entry.id);
      toast(t("syncDiagnosticsPage.retried"));
    } finally {
      setRetrying(null);
    }
  };

  const handleDiscard = async (entry: OutboxEntryRow) => {
    if (discarding !== null || entry.id === undefined) return;
    setDiscarding(entry.id);
    try {
      const snapshot = await discardOutboxEntry(entry);
      invalidateTransactions();
      await refresh();
      if (!snapshot) {
        // El sync-worker tomó la entrada entre el render y el tap — no se
        // descartó nada y anunciarlo sería mentir.
        toast(t("syncDiagnosticsPage.discardBusy"));
        return;
      }
      // Reversible, no confirmable (CLAUDE.md): mismo patrón de deshacer
      // que `useDeleteTransactionWithUndo` — para un insert dead, esta es
      // la única copia del movimiento que existe.
      toast(t("syncDiagnosticsPage.discarded"), {
        duration: 5000,
        action: {
          label: t("transactions.list.undo"),
          onClick: async () => {
            await undoDiscardOutboxEntry(snapshot);
            invalidateTransactions();
            await refresh();
          },
        },
      });
    } finally {
      setDiscarding(null);
    }
  };

  // AC-17 — el bug del upsert mataba TODA la cola: después del fix, lo
  // normal es tener muchas entradas `dead` legítimas, no una.
  const handleRetryAllDead = async () => {
    if (retryingAll) return;
    setRetryingAll(true);
    try {
      const count = await outbox.retryAllDead();
      toast(t("syncDiagnosticsPage.retriedAll", { count }));
    } finally {
      setRetryingAll(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <div style={{ paddingTop: 12, display: "flex", flexDirection: "column", gap: 20, paddingBottom: 24 }}>
        {conflicts.length > 0 ? (
          <section style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div className="t-caption" style={{ color: "var(--text-muted)", padding: "0 4px" }}>{t("conflictsPage.title")}</div>
            {conflicts.map((conflict) => {
              const invoiceTable = conflict.table === "invoices" || conflict.table === "invoice_partners" ? conflict.table : null;
              const mine = invoiceTable ? summarizeInvoiceSide(invoiceTable, conflict.localPayload) : summarize(conflict.localPayload, labelFor);
              const theirs = invoiceTable ? summarizeInvoiceSide(invoiceTable, conflict.serverPayload) : summarize(conflict.serverPayload, labelFor);
              // Las dos formas comparten `amount`; las de factura suman título y estado en vez de categoría y nota.
              const lines = (side: typeof mine) =>
                "title" in side
                  ? [side.title, side.amount, side.status]
                  : [side.amount, side.category, side.note];
              return (
                <div key={conflict.id} style={{ background: "var(--surface-1)", borderRadius: "var(--radius-card)", padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
                  <p className="t-body" style={{ margin: 0, color: "var(--text-primary)" }}>{invoiceTable ? t("invoicing.conflict.explainer") : t("conflictsPage.explainer")}</p>

                  <div style={{ display: "flex", gap: 12 }}>
                    {([["conflictsPage.yours", mine], ["conflictsPage.theirs", theirs]] as const).map(([label, side]) => {
                      const [first, second, third] = lines(side);
                      return (
                        <div key={label} style={{ flex: 1, background: "var(--surface-2)", borderRadius: "var(--radius-input)", padding: 12 }}>
                          <div className="t-caption" style={{ color: "var(--text-muted)" }}>{t(label)}</div>
                          <div style={{ marginTop: 4, fontSize: 15, color: "var(--text-primary)" }}>{first}</div>
                          {second ? <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>{second}</div> : null}
                          {third ? <div style={{ fontSize: 13, color: "var(--text-muted)" }}>{third}</div> : null}
                        </div>
                      );
                    })}
                  </div>

                  <div style={{ display: "flex", gap: 8 }}>
                    <Button variant="secondary" disabled={resolving === conflict.id} onClick={() => handleResolveConflict(conflict, "local")} style={{ flex: 1 }}>
                      {t("conflictsPage.keepMine")}
                    </Button>
                    <Button variant="secondary" disabled={resolving === conflict.id} onClick={() => handleResolveConflict(conflict, "server")} style={{ flex: 1 }}>
                      {t("conflictsPage.keepTheirs")}
                    </Button>
                  </div>
                </div>
              );
            })}
          </section>
        ) : null}

        <section style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div className="t-caption" style={{ color: "var(--text-muted)", padding: "0 4px" }}>{t("syncDiagnosticsPage.outboxSection")}</div>
          {deadCount > 1 ? (
            <Button variant="secondary" disabled={retryingAll} onClick={handleRetryAllDead}>
              {t("syncDiagnosticsPage.retryAll", { count: deadCount })}
            </Button>
          ) : null}
          {entries === undefined ? null : entries.length === 0 ? (
            <EmptyState message={t("syncDiagnosticsPage.empty")} />
          ) : (
            entries.map((entry) => (
              <div key={entry.id} style={{ background: "var(--surface-1)", borderRadius: "var(--radius-card)", padding: 16, display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <span className="t-body" style={{ color: "var(--text-primary)" }}>
                    {t("syncDiagnosticsPage.entryLabel", { table: entry.table, op: t(`syncDiagnosticsPage.ops.${entry.op}`) })}
                  </span>
                  <StatusBadge status={BADGE_STATUS[entry.status]}>{t(`syncDiagnosticsPage.statuses.${entry.status}`)}</StatusBadge>
                </div>
                <div className="t-caption" style={{ color: "var(--text-muted)" }}>
                  {t("syncDiagnosticsPage.createdAt", {
                    when: `${formatNumericDate(locale, new Date(entry.createdAt), dateFormat)} ${formatTimeOfDay(locale, new Date(entry.createdAt))}`,
                  })}
                </div>
                {entry.attempts > 0 ? (
                  <div className="t-caption" style={{ color: "var(--text-muted)" }}>
                    {t("syncDiagnosticsPage.attempts", { count: entry.attempts })}
                  </div>
                ) : null}
                {entry.lastError ? (
                  <div className="t-caption" style={{ color: "var(--critical)" }}>
                    {entry.lastError}
                  </div>
                ) : null}
                {entry.id !== undefined && orphanIds?.has(entry.id) ? (
                  <div className="t-caption" style={{ color: "var(--text-muted)" }}>
                    {t("syncDiagnosticsPage.orphan")}
                  </div>
                ) : null}
                {entry.status === "dead" || entry.status === "failed" || entry.status === "conflict" ? (
                  <div style={{ display: "flex", gap: 8 }}>
                    {entry.status !== "conflict" && !(entry.id !== undefined && orphanIds?.has(entry.id)) ? (
                      <Button variant="secondary" disabled={retrying === entry.id} onClick={() => handleRetry(entry)} style={{ flex: 1 }}>
                        {t("syncDiagnosticsPage.retry")}
                      </Button>
                    ) : null}
                    <Button variant="secondary" disabled={discarding === entry.id} onClick={() => handleDiscard(entry)} style={{ flex: 1 }}>
                      {t("syncDiagnosticsPage.discard")}
                    </Button>
                  </div>
                ) : null}
              </div>
            ))
          )}
        </section>
      </div>
    </div>
  );
}
