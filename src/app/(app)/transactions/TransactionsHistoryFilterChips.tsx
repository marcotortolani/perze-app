"use client";

import { useTranslations } from "next-intl";
import { Chip } from "@/design-system";
import { useCurrentHousehold } from "@/hooks/use-current-household";
import { useScopedAccounts } from "@/hooks/use-scoped-transactions";
import { useCategoryDirectory } from "@/hooks/use-category-directory";
import { useCategories } from "@/hooks/use-categories";
import { useTags } from "@/hooks/use-tags";
import { useRecurringRules } from "@/hooks/use-recurring-rules";
import { usePayees } from "@/hooks/use-payees";
import type { MovementsFilters } from "@/features/movements/MovementsFiltersSheet";
import { summarizeCategorySelection } from "@/features/movements/group-filter-options";

export interface TransactionsHistoryFilterChipsProps {
  filters: MovementsFilters;
  onFiltersChange: (filters: MovementsFilters) => void;
  payeeId: string | null;
  onClearPayee: () => void;
}

interface ActiveChip {
  key: string;
  label: string;
  onRemove: () => void;
}

/**
 * Los filtros activos de la lista, como chips que se quitan de a uno (#116). Neutros a
 * propósito (sin `selected`): el violeta se reserva para la acción primaria. El sheet de
 * Filtros sigue siendo el único lugar donde se editan.
 */
export function TransactionsHistoryFilterChips({ filters, onFiltersChange, payeeId, onClearPayee }: TransactionsHistoryFilterChipsProps) {
  const t = useTranslations();
  const { data: household } = useCurrentHousehold();
  const { accounts } = useScopedAccounts(household?.id);
  const categoryLabel = useCategoryDirectory(household?.id);
  const { data: categories = [] } = useCategories(household?.id);
  const { data: tags = [] } = useTags(household?.id);
  const { data: rules = [] } = useRecurringRules(household?.id);
  const { data: payees = [] } = usePayees(household?.id);

  const kindLabels: Record<string, string> = {
    expense: t("capture.kind.expense"),
    income: t("capture.kind.income"),
    investing: t("transactions.list.investing"),
    transfer: t("capture.kind.transfer"),
    adjustment: t("transactions.list.reconciliation"),
  };

  const chips: ActiveChip[] = [];
  if (filters.kind !== "all") chips.push({ key: "kind", label: kindLabels[filters.kind] ?? filters.kind, onRemove: () => onFiltersChange({ ...filters, kind: "all" }) });
  for (const id of filters.accountIds) {
    const account = accounts.find((a) => a.id === id);
    chips.push({ key: `account:${id}`, label: account ? account.name : id, onRemove: () => onFiltersChange({ ...filters, accountIds: filters.accountIds.filter((x) => x !== id) }) });
  }
  for (const item of summarizeCategorySelection(filters.categoryIds, categories)) {
    if (item.type === "group") {
      chips.push({
        key: `category-group:${item.parentId}`,
        label: t("movements.filters.groupAll", { name: categoryLabel(item.parentId) }),
        onRemove: () => onFiltersChange({ ...filters, categoryIds: filters.categoryIds.filter((x) => !item.ids.includes(x)) }),
      });
    } else {
      chips.push({ key: `category:${item.id}`, label: categoryLabel(item.id), onRemove: () => onFiltersChange({ ...filters, categoryIds: filters.categoryIds.filter((x) => x !== item.id) }) });
    }
  }
  for (const id of filters.tagIds) {
    const tag = tags.find((x) => x.id === id);
    chips.push({ key: `tag:${id}`, label: tag ? tag.name : id, onRemove: () => onFiltersChange({ ...filters, tagIds: filters.tagIds.filter((x) => x !== id) }) });
  }
  for (const id of filters.recurringIds) {
    const rule = rules.find((x) => x.id === id);
    chips.push({ key: `recurring:${id}`, label: rule ? rule.name : id, onRemove: () => onFiltersChange({ ...filters, recurringIds: filters.recurringIds.filter((x) => x !== id) }) });
  }
  if (filters.onlyPending) chips.push({ key: "pending", label: t("movements.filters.onlyPending"), onRemove: () => onFiltersChange({ ...filters, onlyPending: false }) });
  if (payeeId) {
    const payee = payees.find((p) => p.id === payeeId);
    chips.push({ key: "payee", label: payee ? payee.name : payeeId, onRemove: onClearPayee });
  }

  if (chips.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {chips.map((chip) => (
        <Chip key={chip.key} icon="close" maxWidth="100%" aria-label={t("transactions.history.removeFilter", { name: chip.label })} onClick={chip.onRemove}>
          {chip.label}
        </Chip>
      ))}
    </div>
  );
}
