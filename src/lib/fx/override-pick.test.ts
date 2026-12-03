import { describe, expect, it } from "vitest";
import { OVERRIDE_RESOLUTION_CASES } from "./__fixtures__/override-resolution-cases";
import { formatRate, parseRate } from "./rate";
import { pickOverride, type PickableOverride } from "./override-pick";

const toPickable = (r: (typeof OVERRIDE_RESOLUTION_CASES)[number]["rows"][number]): PickableOverride => ({
  id: r.id,
  base: r.base,
  quote: r.quote,
  rate: parseRate(r.rate),
  validFrom: r.validFrom,
  validTo: r.validTo,
  scope: r.scope,
  createdAt: r.createdAt,
});

describe("pickOverride — fixture compartido con el pgTAP 35 (F01..F09)", () => {
  for (const c of OVERRIDE_RESOLUTION_CASES) {
    for (const [i, q] of c.queries.entries()) {
      it(`${c.id}.${i + 1}: ${c.description} [${q.scope} ${q.day}]`, () => {
        const picked = pickOverride(c.rows.map(toPickable), { from: q.from, to: q.to, day: q.day, scope: q.scope });
        expect(picked ? formatRate(picked.rate) : null).toBe(q.expectedRate);
        expect(picked?.id ?? null).toBe(q.expectedRowId);
      });
    }
  }
});

describe("pickOverride — created_at con formatos mezclados", () => {
  const base = { base: "USD", quote: "UYU", validFrom: "2026-11-20", validTo: "2026-11-20", scope: "credit_card" as const };

  it("compara con Date.parse, no como string (local `…Z` con ms contra servidor `…+00:00` sin ms)", () => {
    // Como string, "…10:00:00+00:00" > "…10:00:00.500Z" ('+' < '.' pero '0' vs '.' ...) puede dar cualquier orden:
    // lo que vale es el instante.
    const older = { ...base, id: "a", rate: parseRate("41"), createdAt: "2026-11-20T10:00:00.500Z" };
    const newer = { ...base, id: "b", rate: parseRate("42"), createdAt: "2026-11-20T10:00:01+00:00" };
    expect(pickOverride([older, newer], { from: "USD", to: "UYU", day: "2026-11-20", scope: "credit_card" })?.id).toBe("b");
    expect(pickOverride([newer, older], { from: "USD", to: "UYU", day: "2026-11-20", scope: "credit_card" })?.id).toBe("b");
  });

  it("mismo instante en formatos distintos: desempata el id", () => {
    const a = { ...base, id: "a", rate: parseRate("41"), createdAt: "2026-11-20T10:00:00.000Z" };
    const b = { ...base, id: "b", rate: parseRate("42"), createdAt: "2026-11-20T10:00:00+00:00" };
    expect(pickOverride([a, b], { from: "USD", to: "UYU", day: "2026-11-20", scope: "credit_card" })?.id).toBe("b");
  });
});
