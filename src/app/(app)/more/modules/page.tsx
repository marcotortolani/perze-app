"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, Sheet, Skeleton, Switch, usePageHeader } from "@/design-system";
import { useCurrentHousehold, useInvalidateHousehold } from "@/hooks/use-current-household";
import { useAccounts } from "@/hooks/use-accounts";
import { useTransactions } from "@/hooks/use-transactions";
import { householdsRepo } from "@/lib/repos/households-repo";
import { useHouseholdMembers } from "@/hooks/use-household-members";
import type { EnabledModule } from "@/lib/db/schema";
import { useInvoiceCount } from "@/features/invoices/account-visibility-guard";
import { useInvalidateInvoices } from "@/hooks/use-invoices";
import { ensureDemoDbFlag, isLocalDemoData } from "@/lib/demo/demo-session";

type ListedModule = EnabledModule;

const MODULE_ORDER: ListedModule[] = ["budgets", "goals", "recurring", "debts", "investments", "family", "invoicing"];

/** A9 — Ajustes → Módulos. Apagar oculta, nunca borra; la advertencia lleva números reales, nunca inventados. */
export default function ModulesPage() {
  const t = useTranslations();
  const router = useRouter();
  const { data: household } = useCurrentHousehold();
  const invalidateHousehold = useInvalidateHousehold();
  const { data: accounts } = useAccounts(household?.id);
  const { data: transactions } = useTransactions(household?.id);
  const { data: members } = useHouseholdMembers(household?.id);
  const invoiceCount = useInvoiceCount(household?.id);
  const invalidateInvoices = useInvalidateInvoices(household?.id);
  const [confirmModule, setConfirmModule] = useState<ListedModule | null>(null);
  usePageHeader({ title: t("morePage.modules"), onBack: () => router.back(), backLabel: t("ds.appHeader.back") });

  const usage = useMemo(() => {
    const recurringCount = new Set((transactions ?? []).map((tx) => tx.recurringId).filter(Boolean)).size;
    const installmentCount = new Set((transactions ?? []).map((tx) => tx.installmentGroupId).filter(Boolean)).size;
    const debtAccounts = (accounts ?? []).filter((a) => a.kind === "loan" || a.kind === "receivable").length;
    const investmentAccounts = (accounts ?? []).filter((a) => a.kind === "broker").length;
    const otherMembers = Math.max((members ?? []).length - 1, 0);
    return {
      budgets: 0,
      goals: 0,
      recurring: recurringCount,
      debts: installmentCount + debtAccounts,
      investments: investmentAccounts,
      family: otherMembers,
      invoicing: invoiceCount,
    } satisfies Record<ListedModule, number>;
  }, [transactions, accounts, members, invoiceCount]);

  if (!household) {
    return (
      <div style={{ paddingTop: 16 }}>
        <Skeleton width="100%" height={60} style={{ marginBottom: 8 }} />
        <Skeleton width="100%" height={60} style={{ marginBottom: 8 }} />
        <Skeleton width="100%" height={60} />
      </div>
    );
  }

  const enabled = new Set(household.enabledModules);

  const setModule = async (module: ListedModule, on: boolean) => {
    const next = on ? [...new Set([...household.enabledModules, module])] : household.enabledModules.filter((m) => m !== module);
    await householdsRepo.update(household.id, { enabledModules: next });
    invalidateHousehold();
    // Solo en la demo local: los datos de ejemplo de Facturación se siembran al prenderla, una única vez.
    if (on && module === "invoicing") {
      await ensureDemoDbFlag();
      if (isLocalDemoData()) {
        try {
          const { seedDemoInvoicing } = await import("@/lib/seed/demo-invoicing");
          const seeded = await seedDemoInvoicing(household, {
            incomeCategoryName: t("invoicing.incomeCategoryName"),
            taxLiabilityName: t("invoicing.taxLiabilityName"),
            partnerLiabilityName: (name) => t("invoicing.partnerLiabilityName", { name }),
            legNote: (n) => t("invoicing.legNote", { number: n }),
          });
          // El cobro de ejemplo tocó movimientos, cuentas y categorías además de las facturas.
          if (seeded) invalidateInvoices();
        } catch (error) {
          // Los datos de ejemplo son un extra: si fallan, el módulo queda prendido y vacío.
          console.error("[demo] no se pudieron sembrar las facturas de ejemplo", error);
        }
      }
    }
  };

  const handleToggle = (module: ListedModule, on: boolean) => {
    if (!on && usage[module] > 0) {
      setConfirmModule(module);
      return;
    }
    void setModule(module, on);
  };

  const confirmDisable = async () => {
    if (!confirmModule) return;
    await setModule(confirmModule, false);
    setConfirmModule(null);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <div style={{ flex: 1, display: "flex", flexDirection: "column", paddingTop: 12, gap: 4 }}>
        <p className="t-body" style={{ margin: 0, color: "var(--text-secondary)" }}>
          {t("modulesPage.subtitle")}
        </p>
        <div style={{ height: 4 }} />
        {MODULE_ORDER.map((module) => (
          <div key={module} style={{ display: "flex", alignItems: "center", gap: 16, padding: "12px 4px" }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 16, lineHeight: "24px", color: "var(--text-primary)" }}>{t(`modulesPage.modules.${module}.label`)}</div>
              <div style={{ fontSize: 13, lineHeight: "18px", color: "var(--text-secondary)" }}>{t(`modulesPage.modules.${module}.description`)}</div>
            </div>
            <Switch checked={enabled.has(module)} onChange={(on) => handleToggle(module, on)} id={`module-${module}`} />
          </div>
        ))}
        <div style={{ marginTop: "auto", paddingBottom: 24, fontSize: 13, color: "var(--text-secondary)" }}>{t("modulesPage.footnote")}</div>
      </div>

      <Sheet open={confirmModule !== null} title={t("modulesPage.confirmTitle")} onClose={() => setConfirmModule(null)} height={260}>
        {confirmModule ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <p className="t-body" style={{ margin: 0, color: "var(--text-primary)" }}>
              {t(`modulesPage.confirmBody.${confirmModule}`, { count: usage[confirmModule] })}
            </p>
            <Button variant="danger" onClick={confirmDisable}>
              {t("modulesPage.confirmDisable")}
            </Button>
            <Button variant="secondary" onClick={() => setConfirmModule(null)}>
              {t("common.cancel")}
            </Button>
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}
