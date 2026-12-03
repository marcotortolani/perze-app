import type { AccountRow, HouseholdRow } from "@/lib/db/schema";
import { accountsRepo, type NewAccountInput } from "@/lib/repos/accounts-repo";
import { todayIso } from "@/lib/dates/today";
import type { Locale } from "@/i18n/formatting";
import { addToDebt } from "@/features/debts/pay-debt";

/**
 * Saldo inicial de la cuenta del préstamo. Sin destino de la plata: queda
 * en `-pendiente` (la deuda existe, la plata no se registra en la app).
 * Con destino: arranca en 0 y la transferencia préstamo → cuenta es la que
 * la deja en `-principal`; si además arrancara en `-principal`, la deuda
 * quedaría duplicada.
 */
export function debtAccountOpeningBalance(owed: bigint, moneyEnteredIntoAccount: boolean): bigint {
  return moneyEnteredIntoAccount ? 0n : -owed;
}

export interface BuildDebtAccountParams {
  household: Pick<HouseholdRow, "id" | "baseCountry">;
  userId: string;
  name: string;
  currencyCode: string;
  /** Interés anual de la deuda, si lo tiene. */
  interestRate: number | null;
  termMonths: number | null;
  openingBalance: bigint;
}

/** Cuenta `loan` respaldada por una deuda: respeta SU moneda, nunca la base. */
export function buildDebtAccountInput(p: BuildDebtAccountParams): NewAccountInput {
  return {
    householdId: p.household.id,
    ownerId: p.userId,
    name: p.name,
    kind: "loan",
    institutionId: null,
    countryCode: p.household.baseCountry,
    currencyCode: p.currencyCode,
    openingBalance: p.openingBalance,
    openingDate: todayIso(),
    creditLimit: null,
    statementDay: null,
    dueDay: null,
    interestRate: p.interestRate !== null ? String(p.interestRate) : null,
    termMonths: p.termMonths,
    includeInNetWorth: true,
    visibility: "household",
    color: null,
    icon: null,
    archivedAt: null,
    createdBy: p.userId,
  };
}

export interface CreateDebtAccountParams extends Omit<BuildDebtAccountParams, "openingBalance"> {
  /** Lo que se debe hoy (capital pendiente), en la moneda de la deuda. */
  owed: bigint;
  /** "¿Dónde entró la plata?": cuenta que recibió el préstamo. `null` = no registrar. */
  receivedInto: AccountRow | null;
  fullHousehold: HouseholdRow;
  locale: Locale;
  note: string;
}

/** Crea la cuenta pasiva de la deuda y, si se eligió dónde entró la plata, la transferencia préstamo → cuenta. */
export async function createDebtAccount(p: CreateDebtAccountParams): Promise<AccountRow> {
  const account = await accountsRepo.create(buildDebtAccountInput({ ...p, openingBalance: debtAccountOpeningBalance(p.owed, p.receivedInto !== null) }));
  if (p.receivedInto && p.owed > 0n) {
    try {
      await addToDebt({
        household: p.fullHousehold,
        userId: p.userId,
        debtAccount: account,
        target: p.receivedInto,
        amount: p.owed,
        // Sin tasa tipeada: la resuelve `saveDraftAsTransaction` (cotización o `pending`).
        rate: null,
        occurredAt: new Date().toISOString(),
        note: p.note,
        locale: p.locale,
      });
    } catch (error) {
      // Sin la transferencia la cuenta nace en 0 y no representa nada: no se deja huérfana.
      await accountsRepo.archive(account.id).catch(() => {});
      throw error;
    }
  }
  return account;
}
