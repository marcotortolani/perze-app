// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RecurringRuleRow } from "@/lib/db/schema";
import RecurringRuleDetailPage from "../page";

/** #050 — archivar una recurrente ofrece Deshacer en el toast. */

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));
vi.mock("@/design-system", async (importActual) => ({ ...(await importActual<typeof import("@/design-system")>()), usePageHeader: () => undefined }));
vi.mock("@/hooks/use-current-household", () => ({ useCurrentHousehold: () => ({ data: { id: "hh-1", baseCurrency: "UYU" } }) }));
vi.mock("@/hooks/use-current-user", () => ({ useEffectiveUserId: () => "u-1" }));
vi.mock("@/hooks/use-accounts", () => ({ useAccounts: () => ({ data: [] }) }));
vi.mock("@/hooks/use-categories", () => ({ useCategories: () => ({ data: [] }) }));
vi.mock("@/hooks/use-category-label", () => ({ useCategoryLabel: () => () => "" }));
vi.mock("@/hooks/use-recurring-rule-history", () => ({ useRecurringRuleHistory: () => ({ data: [] }) }));
vi.mock("@/hooks/use-transactions", () => ({ useInvalidateTransactions: () => vi.fn() }));
const rule = { id: "r1", name: "Alquiler", kind: "expense", categoryId: null, accountId: "a1", fallbackAccountId: null, expectedAmount: 100n, currencyCode: "UYU", frequency: "monthly", anchorDate: "2026-01-01", dayOfMonth: 1, autoPost: true, endDate: null, archivedAt: null } as RecurringRuleRow;
const invalidate = vi.fn();
vi.mock("@/hooks/use-recurring-rules", () => ({ useRecurringRules: () => ({ data: [rule] }), useInvalidateRecurringRules: () => invalidate }));

const archive = vi.fn().mockResolvedValue(undefined);
const unarchive = vi.fn().mockResolvedValue(undefined);
vi.mock("@/lib/repos/recurring-rules-repo", () => ({ recurringRulesRepo: { archive: (...a: unknown[]) => archive(...a), unarchive: (...a: unknown[]) => unarchive(...a) } }));
const toast = vi.fn();
vi.mock("sonner", () => ({ toast: (...a: unknown[]) => toast(...a) }));

const messages = { ds: { appHeader: { back: "Volver" } }, recurringPage: { archive: "Archivar", archived: "Recurrente archivada.", undo: "Deshacer" } };

describe("RecurringRuleDetailPage — archivar con Deshacer", () => {
  beforeEach(() => { archive.mockClear(); unarchive.mockClear(); toast.mockClear(); invalidate.mockClear(); });
  afterEach(cleanup);

  it("archiva, el toast trae Deshacer y Deshacer llama unarchive", async () => {
    await act(async () => {
      render(
        <QueryClientProvider client={new QueryClient()}>
          <NextIntlClientProvider locale="es" messages={messages} onError={() => undefined} getMessageFallback={({ key }) => key}>
            <RecurringRuleDetailPage params={Promise.resolve({ id: "r1" })} />
          </NextIntlClientProvider>
        </QueryClientProvider>
      );
    });
    await act(async () => { fireEvent.click(screen.getByText("Archivar")); });
    expect(archive).toHaveBeenCalledWith("r1");
    const [message, options] = toast.mock.calls[0] as [string, { action: { label: string; onClick: () => Promise<void> } }];
    expect(message).toBe("Recurrente archivada.");
    expect(options.action.label).toBe("Deshacer");
    await act(async () => { await options.action.onClick(); });
    expect(unarchive).toHaveBeenCalledWith("r1");
    expect(invalidate).toHaveBeenCalledTimes(2);
  });
});
