"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState, Skeleton, TransactionRow, usePageHeader } from "@/design-system";
import type { IconName } from "@/design-system/core/Icon";
import { useCurrentHousehold } from "@/hooks/use-current-household";
import { useAccounts } from "@/hooks/use-accounts";
import { useCategories } from "@/hooks/use-categories";
import { useCategoryLabel } from "@/hooks/use-category-label";
import { useConfirmDraft, useDraftTransactions } from "@/hooks/use-draft-transactions";
import { useQueryErrorState } from "@/hooks/use-query-error-state";
import { useDeleteTransactionWithUndo } from "@/features/movements/use-delete-transaction";
import { DRAFT_SOURCE_KEY } from "@/features/movements/draft-source";
import { isEditableKind } from "@/features/movements/editable-kind";
import { transactionRowRate } from "@/lib/fx/row-rate";
import type { TransactionRow as TransactionRecord } from "@/lib/db/schema";

/**
 * #087 — bandeja "Por revisar" (`/transactions/review`). Cada borrador se puede confirmar de un toque
 * (`confirmDraft`: pasa a `cleared` y recién ahí mueve el saldo), editar (la edición no toca el `status`,
 * sigue siendo borrador y al volver se confirma) o descartar (soft delete con "Deshacer").
 */
export function ReviewInboxContent() {
  const t = useTranslations();
  const router = useRouter();
  usePageHeader({ title: t("transactions.review.title"), onBack: () => router.back(), backLabel: t("transactions.detail.back") });
  const categoryLabel = useCategoryLabel();
  const { data: household } = useCurrentHousehold();
  const { data: accounts = [] } = useAccounts(household?.id);
  const { data: categories = [] } = useCategories(household?.id);
  const draftsQuery = useDraftTransactions(household?.id);
  const confirmDraft = useConfirmDraft(household?.id);
  const discardDraft = useDeleteTransactionWithUndo(household?.id);
  const errorState = useQueryErrorState(draftsQuery, { what: t("transactions.list.errorWhat") });

  if (errorState) return <ErrorState {...errorState} />;
  if (draftsQuery.isLoading || !household) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 12, paddingTop: 16 }}>
        <Skeleton height={96} />
        <Skeleton height={96} />
      </div>
    );
  }

  const drafts = draftsQuery.data ?? [];
  if (drafts.length === 0) {
    return <EmptyState message={t("transactions.review.empty")} actionLabel={t("transactions.review.emptyAction")} onAction={() => router.push("/transactions")} />;
  }

  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const categoryById = new Map(categories.map((c) => [c.id, c]));

  const handleConfirm = async (tx: TransactionRecord) => {
    await confirmDraft(tx.id);
    toast(t("transactions.review.confirmed"));
  };

  return (
    <div className="mx-auto w-full max-w-[640px]" style={{ display: "flex", flexDirection: "column", gap: 16, paddingTop: 16, paddingBottom: 24 }}>
      <p className="t-caption" style={{ color: "var(--text-muted)", margin: 0 }}>
        {t("transactions.review.hint")}
      </p>
      <ul aria-label={t("transactions.review.listLabel")} style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 12 }}>
        {drafts.map((tx) => {
          const category = tx.categoryId ? categoryById.get(tx.categoryId) : undefined;
          const account = accountById.get(tx.accountId);
          const rate = transactionRowRate(tx);
          return (
            <li key={tx.id} style={{ background: "var(--surface-1)", borderRadius: "var(--radius-card)", padding: "4px 12px 12px", display: "flex", flexDirection: "column", gap: 8 }}>
              <TransactionRow
                icon={(category?.icon as IconName | undefined) ?? "cart"}
                merchant={category ? categoryLabel(category) : (tx.note ?? t("transactions.list.movement"))}
                meta={[account?.name, t(DRAFT_SOURCE_KEY[tx.source])].filter(Boolean).join(" · ")}
                value={rate.value}
                noRate={rate.noRate}
                polarity={tx.kind === "income" ? "positive" : tx.kind === "transfer" ? "neutral" : "negative"}
                onClick={() => router.push(`/transactions?tx=${tx.id}`)}
              />
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <Button variant="primary" size="sm" fullWidth={false} onClick={() => void handleConfirm(tx)} style={{ flex: "1 1 100px" }}>
                  {t("transactions.review.confirm")}
                </Button>
                {isEditableKind(tx.kind) ? (
                  <Button variant="secondary" size="sm" fullWidth={false} onClick={() => router.push(`/transactions/${tx.id}/edit`)} style={{ flex: "1 1 80px" }}>
                    {t("transactions.review.edit")}
                  </Button>
                ) : null}
                <Button variant="ghost" size="sm" fullWidth={false} onClick={() => void discardDraft(tx.id)} style={{ flex: "1 1 80px" }}>
                  {t("transactions.review.discard")}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
