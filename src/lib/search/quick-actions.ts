/** Atajos del buscador que dependen de `enabled_modules` (D30): un módulo apagado no aparece. */
export interface ModuleQuickAction {
  id: string;
  labelKey: string;
  route: string;
}

/** Mismo orden y mismas rutas que `/more`. Puro, para poder testear el gating sin montar el overlay. */
export function moduleQuickActions(enabledModules: readonly string[]): ModuleQuickAction[] {
  const all: Array<ModuleQuickAction & { module: string }> = [
    { module: "budgets", id: "budgets", labelKey: "morePage.budgets", route: "/budgets" },
    { module: "goals", id: "goals", labelKey: "morePage.goals", route: "/goals" },
    { module: "recurring", id: "recurring", labelKey: "morePage.recurring", route: "/recurring" },
    { module: "debts", id: "debts", labelKey: "morePage.debts", route: "/debts" },
    { module: "investments", id: "investments", labelKey: "nav.investments", route: "/investments" },
    { module: "invoicing", id: "invoicing", labelKey: "morePage.invoicing", route: "/invoices" },
    { module: "family", id: "family", labelKey: "morePage.family", route: "/family" },
  ];
  return all.filter((a) => enabledModules.includes(a.module)).map(({ id, labelKey, route }) => ({ id, labelKey, route }));
}
