import { describe, expect, it, vi } from "vitest";
import { accountDismissPolicy, initialAccountDraft, isAccountDraftDirty, type AccountDraft } from "./account-draft";

const initial = initialAccountDraft(undefined, "es");
const draft = (over: Partial<AccountDraft> = {}): AccountDraft => ({ ...initial, ...over });

describe("isAccountDraftDirty", () => {
  it("elegir el tipo no ensucia: es lo que lleva al paso de detalles", () => {
    expect(isAccountDraftDirty(draft({ kind: "savings" }), initial)).toBe(false);
  });

  it.each<Partial<AccountDraft>>([
    { name: "Caja" },
    { countryCode: "AR" },
    { currencyCode: "USD" },
    { color: "blue" as AccountDraft["color"] },
    { openingExpr: "1500" },
    { includeInNetWorth: false },
    { visibility: "private" },
    { statementDay: "5" },
    { dueDay: "15" },
    { creditLimitExpr: "900" },
    { interestRate: "12" },
    { termMonths: "24" },
    { joinGroupId: "g1" },
    { createNewGroup: true },
  ])("cambiar %o lo ensucia", (over) => {
    expect(isAccountDraftDirty(draft(over), initial)).toBe(true);
  });
});

describe("accountDismissPolicy", () => {
  it("el click afuera bloquea solo si se tocó algo, y nunca descarta", () => {
    const onDiscard = vi.fn();
    expect(accountDismissPolicy("backdrop", draft(), initial, onDiscard)).toBe("close");
    expect(accountDismissPolicy("backdrop", draft({ name: "Caja" }), initial, onDiscard)).toBe("block");
    expect(onDiscard).not.toHaveBeenCalled();
  });

  it.each(["esc", "close"] as const)("%s cierra, y entrega el borrador solo si se tocó algo", (source) => {
    const onDiscard = vi.fn();
    expect(accountDismissPolicy(source, draft({ kind: "savings" }), initial, onDiscard)).toBe("close");
    expect(onDiscard).not.toHaveBeenCalled();
    const touched = draft({ kind: "savings", name: "Caja" });
    expect(accountDismissPolicy(source, touched, initial, onDiscard)).toBe("close");
    expect(onDiscard).toHaveBeenCalledExactlyOnceWith(touched);
  });
});
