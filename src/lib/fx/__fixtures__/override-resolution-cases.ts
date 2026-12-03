/**
 * Shared table of cases for the fx override resolution rule (#018).
 *
 * The SQL function `public.fx_override_rate` (pgTAP `35_fx_overrides_scope.sql`)
 * and the client resolver (#018b: `pickCardOverride`, `getManualOverride`)
 * must pick the same override for the same rows. Both suites replay THESE
 * cases, citing the id (F01...), so the rule cannot drift between server
 * and client.
 *
 * Rule: candidates are the household's overrides of the pair in either
 * direction, `rate > 0`, valid on the day, with scope in ('all', S). Order:
 * specific scope first (only when S is not 'all'), then `valid_from DESC`,
 * `created_at DESC`, `id DESC`. The first wins; the opposite direction is
 * returned as `1 / rate` rounded to 12 decimals.
 *
 * Rates are strings on purpose: `numeric(24, 12)` must not pass through a
 * JS number.
 */

import type { OverrideScope } from "../override-pick";


export interface OverrideCaseRow {
  /** Sortable id: the tie-break compares ids as plain strings. */
  id: string;
  base: string;
  quote: string;
  rate: string;
  validFrom: string;
  /** `null` = open; `validTo < validFrom` = voided. */
  validTo: string | null;
  scope: OverrideScope;
  createdAt: string;
}

export interface OverrideCaseQuery {
  from: string;
  to: string;
  day: string;
  scope: OverrideScope;
  /** Expected rate (12 decimals) or `null` when no override applies. */
  expectedRate: string | null;
  /** Expected winning row, when there is one. */
  expectedRowId: string | null;
}

export interface OverrideResolutionCase {
  id: string;
  description: string;
  rows: readonly OverrideCaseRow[];
  queries: readonly OverrideCaseQuery[];
}

const DAY = "2026-11-20";
const NEXT_DAY = "2026-11-21";
const VOIDED_TO = "2026-11-19";

const rid = (n: number): string =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const row = (
  n: number,
  fields: Partial<OverrideCaseRow> &
    Pick<OverrideCaseRow, "rate" | "createdAt">,
): OverrideCaseRow => ({
  id: rid(n),
  base: "USD",
  quote: "UYU",
  validFrom: DAY,
  validTo: null,
  scope: "all",
  ...fields,
});

const q = (
  scope: OverrideScope,
  expectedRate: string | null,
  expectedRowId: string | null,
  day: string = DAY,
  from: string = "USD",
  to: string = "UYU",
): OverrideCaseQuery => ({ from, to, day, scope, expectedRate, expectedRowId });

export const OVERRIDE_RESOLUTION_CASES: readonly OverrideResolutionCase[] = [
  {
    id: "F01",
    description:
      "two 'all' with the same valid_from: the greater created_at wins",
    rows: [
      row(1, {
        rate: "41.000000000000",
        createdAt: "2026-11-20T10:00:00.000Z",
      }),
      row(2, {
        rate: "42.000000000000",
        createdAt: "2026-11-20T10:05:00.000Z",
      }),
    ],
    queries: [q("all", "42.000000000000", rid(2))],
  },
  {
    id: "F02",
    description: "same valid_from and created_at: the greater id wins",
    rows: [
      row(1, {
        rate: "41.000000000000",
        createdAt: "2026-11-20T10:00:00.000Z",
      }),
      row(2, {
        rate: "42.000000000000",
        createdAt: "2026-11-20T10:00:00.000Z",
      }),
    ],
    queries: [q("all", "42.000000000000", rid(2))],
  },
  {
    id: "F03",
    description: "stored in the opposite direction: returns 1 / rate",
    rows: [
      row(1, {
        base: "UYU",
        quote: "USD",
        rate: "0.025000000000",
        createdAt: "2026-11-20T10:00:00.000Z",
      }),
    ],
    queries: [q("all", "40.000000000000", rid(1))],
  },
  {
    id: "F04",
    description: "a voided row (valid_to < valid_from) is never in force",
    rows: [
      row(1, {
        rate: "42.000000000000",
        validTo: VOIDED_TO,
        scope: "credit_card",
        createdAt: "2026-11-20T10:00:00.000Z",
      }),
    ],
    queries: [q("credit_card", null, null), q("all", null, null)],
  },
  {
    id: "F05",
    description:
      "card scope beats a NEWER 'all' when asked with card scope; ignored when asked with 'all'",
    rows: [
      row(1, {
        rate: "42.000000000000",
        scope: "credit_card",
        validTo: DAY,
        createdAt: "2026-11-20T10:00:00.000Z",
      }),
      row(2, {
        rate: "41.500000000000",
        createdAt: "2026-11-20T11:00:00.000Z",
      }),
    ],
    queries: [
      q("credit_card", "42.000000000000", rid(1)),
      q("all", "41.500000000000", rid(2)),
    ],
  },
  {
    id: "F06",
    description: "a card override of D+1 does not apply on D",
    rows: [
      row(1, {
        rate: "42.000000000000",
        scope: "credit_card",
        validFrom: NEXT_DAY,
        validTo: NEXT_DAY,
        createdAt: "2026-11-20T10:00:00.000Z",
      }),
    ],
    queries: [
      q("credit_card", null, null, DAY),
      q("credit_card", "42.000000000000", rid(1), NEXT_DAY),
    ],
  },
  {
    id: "F07",
    description:
      "card overrides in opposite directions: the last one wins (inverse of its rate)",
    rows: [
      row(1, {
        rate: "42.000000000000",
        scope: "credit_card",
        validTo: DAY,
        createdAt: "2026-11-20T10:00:00.000Z",
      }),
      row(2, {
        base: "UYU",
        quote: "USD",
        rate: "0.023500000000",
        scope: "credit_card",
        validTo: DAY,
        createdAt: "2026-11-20T10:30:00.000Z",
      }),
    ],
    queries: [q("credit_card", "42.553191489362", rid(2))],
  },
  {
    id: "F08",
    description:
      "voiding the last card override: the previous card one rules again",
    rows: [
      row(1, {
        rate: "42.000000000000",
        scope: "credit_card",
        validTo: DAY,
        createdAt: "2026-11-20T10:00:00.000Z",
      }),
      row(2, {
        rate: "43.000000000000",
        scope: "credit_card",
        validTo: VOIDED_TO,
        createdAt: "2026-11-20T10:30:00.000Z",
      }),
      row(3, {
        rate: "41.000000000000",
        validFrom: "2026-11-01",
        createdAt: "2026-11-01T09:00:00.000Z",
      }),
    ],
    queries: [
      q("credit_card", "42.000000000000", rid(1)),
      q("all", "41.000000000000", rid(3)),
    ],
  },
  {
    id: "F08b",
    description: "with every card override voided, the general one rules",
    rows: [
      row(1, {
        rate: "42.000000000000",
        scope: "credit_card",
        validTo: VOIDED_TO,
        createdAt: "2026-11-20T10:00:00.000Z",
      }),
      row(2, {
        rate: "43.000000000000",
        scope: "credit_card",
        validTo: VOIDED_TO,
        createdAt: "2026-11-20T10:30:00.000Z",
      }),
      row(3, {
        rate: "41.000000000000",
        validFrom: "2026-11-01",
        createdAt: "2026-11-01T09:00:00.000Z",
      }),
    ],
    queries: [q("credit_card", "41.000000000000", rid(3))],
  },
  {
    id: "F09",
    description:
      "rate = 0 is ignored (older valid row wins; alone it resolves to nothing)",
    rows: [
      row(1, {
        rate: "41.000000000000",
        validFrom: "2026-11-01",
        createdAt: "2026-11-01T09:00:00.000Z",
      }),
      row(2, { rate: "0.000000000000", createdAt: "2026-11-20T10:00:00.000Z" }),
    ],
    queries: [
      q("all", "41.000000000000", rid(1)),
      q("all", null, null, "2026-10-15"),
    ],
  },
];
