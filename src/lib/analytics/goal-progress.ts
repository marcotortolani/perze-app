import { convert, type ScaledRate } from "@/lib/fx/rate";
import { money, type Money } from "@/lib/money/money";

/**
 * TEC-10 / UX-04 — el saldo de la cuenta que respalda una meta está en la
 * moneda de la CUENTA, y el objetivo en la de la META. Comparar los dos
 * `bigint` crudos mezclaba monedas (USD 2.000 contra UYU 100.000 daba 2 %).
 * Acá todo se lleva a la moneda de la meta con la cotización de hoy; si no
 * hay cotización el resultado es `needs-fx` y nunca se inventa un rate 1.
 */
export type GoalProgress =
  | { status: "no-account" }
  | { status: "needs-fx"; native: Money; from: string; to: string }
  | {
      status: "ok";
      /** Saldo ya en la moneda de la meta. */
      saved: Money;
      /** Saldo en la moneda de la cuenta; `null` si coincide con la de la meta. */
      native: Money | null;
      /** 0–1. */
      progress: number;
      /** Lo que falta (negativo si se superó el objetivo), en la moneda de la meta. */
      remaining: bigint;
      /** Aporte mensual neto convertido; `null` si no se pasó `monthlyRateNative`. */
      monthlyRate: bigint | null;
    };

export interface GoalProgressInput {
  goal: { targetAmount: bigint; currencyCode: string };
  account: { currencyCode: string; currentBalance: bigint } | undefined;
  /** `undefined` = misma moneda o no se pidió; `null` = se pidió y no hay cotización. */
  rate: ScaledRate | null | undefined;
  /** `computeContributionRate`, en la moneda de la cuenta. */
  monthlyRateNative?: bigint;
}

/** Clave estable de un par de monedas, compartida por el hook y las pantallas. */
export function fxPairKey(from: string, to: string): string {
  return `${from}>${to}`;
}

/** Par `cuenta → meta` a cotizar, o `null` si no hace falta (sin cuenta o misma moneda). */
export function goalFxPair(
  goal: { currencyCode: string },
  account: { currencyCode: string } | undefined
): { from: string; to: string } | null {
  if (!account || account.currencyCode === goal.currencyCode) return null;
  return { from: account.currencyCode, to: goal.currencyCode };
}

const PROGRESS_SCALE = 10_000n;

/** Razón saved/target en bigint, acotada a [0, 1]; `Number()` solo sobre la razón ya escalada. */
function ratio(saved: bigint, target: bigint): number {
  if (target <= 0n || saved <= 0n) return 0;
  const scaled = (saved * PROGRESS_SCALE) / target;
  return Number(scaled > PROGRESS_SCALE ? PROGRESS_SCALE : scaled) / Number(PROGRESS_SCALE);
}

export function computeGoalProgress({ goal, account, rate, monthlyRateNative }: GoalProgressInput): GoalProgress {
  if (!account) return { status: "no-account" };

  const native = money(account.currentBalance, account.currencyCode);

  if (account.currencyCode === goal.currencyCode) {
    return {
      status: "ok",
      saved: native,
      native: null,
      progress: ratio(native.amount, goal.targetAmount),
      remaining: goal.targetAmount - native.amount,
      monthlyRate: monthlyRateNative ?? null,
    };
  }

  if (rate === null || rate === undefined) {
    return { status: "needs-fx", native, from: account.currencyCode, to: goal.currencyCode };
  }

  const saved = convert(native, goal.currencyCode, rate);
  const monthlyRate =
    monthlyRateNative === undefined ? null : convert(money(monthlyRateNative, account.currencyCode), goal.currencyCode, rate).amount;

  return {
    status: "ok",
    saved,
    native,
    progress: ratio(saved.amount, goal.targetAmount),
    remaining: goal.targetAmount - saved.amount,
    monthlyRate,
  };
}
