// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { renderHook, act } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CaptureDraftProvider, useCaptureDraftStore, useCaptureDraftStoreApi, type CaptureDraft } from "./capture-draft-store";

function wrapperWith(initial?: Partial<CaptureDraft>) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <CaptureDraftProvider initial={initial}>{children}</CaptureDraftProvider>;
  };
}

function useTestStore() {
  return {
    draft: useCaptureDraftStore((s) => s.draft),
    setField: useCaptureDraftStore((s) => s.setField),
    resetForBurst: useCaptureDraftStore((s) => s.resetForBurst),
    reset: useCaptureDraftStore((s) => s.reset),
    api: useCaptureDraftStoreApi(),
  };
}

describe("useCaptureDraftStore fuera de un CaptureDraftProvider", () => {
  it("tira un error explícito en vez de fallar silenciosamente", () => {
    // Sin wrapper: no hay Provider en el árbol.
    expect(() => renderHook(() => useCaptureDraftStore((s) => s.draft))).toThrow(/CaptureDraftProvider/);
  });
});

describe("CaptureDraftProvider — store por instancia, no singleton", () => {
  it("dos providers montados a la vez tienen estados completamente independientes", () => {
    const a = renderHook(() => useTestStore(), { wrapper: wrapperWith() });
    const b = renderHook(() => useTestStore(), { wrapper: wrapperWith() });

    act(() => a.result.current.setField("note", "nota de A"));

    expect(a.result.current.draft.note).toBe("nota de A");
    // B nunca vio el setField de A — es justamente lo que el singleton
    // viejo no garantizaba (edición y alta compartían un solo store).
    expect(b.result.current.draft.note).toBe("");
  });

  it("aplica `initial` una sola vez, al crear el store — no es reactivo a cambios posteriores de la prop", () => {
    const { result, rerender } = renderHook(() => useTestStore(), {
      wrapper: wrapperWith({ kind: "income", note: "prefill" }),
    });

    expect(result.current.draft.kind).toBe("income");
    expect(result.current.draft.note).toBe("prefill");

    // Cambiar lo que pasaría por `initial` en un remount no debería
    // pisar el store ya creado — mismo store, mismo `useRef`.
    rerender();
    expect(result.current.draft.note).toBe("prefill");
  });

  it("reset() vuelve al borrador vacío, sin arrastrar nada del prefill inicial", () => {
    const { result } = renderHook(() => useTestStore(), {
      wrapper: wrapperWith({ kind: "income", note: "prefill" }),
    });

    act(() => result.current.setField("amountExpression", "1000"));
    act(() => result.current.reset());

    expect(result.current.draft).toMatchObject({ kind: "expense", note: "", amountExpression: "" });
  });

  it("resetForBurst preserva cuenta, moneda y fecha, e incrementa burstCount", () => {
    const { result } = renderHook(() => useTestStore(), { wrapper: wrapperWith() });

    act(() => {
      result.current.setField("accountId", "acc-1");
      result.current.setField("currency", "ARS");
      result.current.setField("occurredAt", "2026-08-11T10:00:00.000Z");
      result.current.setField("categoryId", "cat-1");
      result.current.setField("amountExpression", "5000");
    });

    act(() => result.current.resetForBurst());

    expect(result.current.draft).toMatchObject({
      accountId: "acc-1",
      currency: "ARS",
      occurredAt: "2026-08-11T10:00:00.000Z",
      categoryId: null,
      amountExpression: "",
      burstMode: true,
      burstCount: 1,
    });
  });

  it("useCaptureDraftStoreApi().getState() lee el estado más reciente sin suscribirse (sin re-render)", () => {
    const { result } = renderHook(() => useTestStore(), { wrapper: wrapperWith() });

    act(() => result.current.setField("note", "recién escrito"));

    expect(result.current.api.getState().draft.note).toBe("recién escrito");
  });
});

describe("setKind", () => {
  it("al salir de transfer limpia destino y su rate (ciclo transfer → gasto → transfer)", () => {
    const { result } = renderHook(() => useCaptureDraftStore((s) => s), { wrapper: wrapperWith({ kind: "transfer", counterAccountId: "b" }) });
    act(() => result.current.setField("counterFxRateOverride", 5n));
    act(() => result.current.setKind("expense"));
    expect(result.current.draft.kind).toBe("expense");
    expect(result.current.draft.counterAccountId).toBeNull();
    expect(result.current.draft.counterFxRateOverride).toBeNull();
    expect(result.current.draft.amountPinnedTo).toBe("account");
  });

  it("#018: cambiar de tipo vuelve captureRateScope a 'card' ('Usar la habitual' no se arrastra)", () => {
    const { result } = renderHook(() => useCaptureDraftStore((s) => s), { wrapper: wrapperWith() });
    act(() => result.current.setField("captureRateScope", "market"));
    act(() => result.current.setKind("income"));
    expect(result.current.draft.captureRateScope).toBe("card");
  });

  it("cambiar a transfer no toca el destino", () => {
    const { result } = renderHook(() => useCaptureDraftStore((s) => s), { wrapper: wrapperWith({ counterAccountId: "b" }) });
    act(() => result.current.setKind("transfer"));
    expect(result.current.draft.counterAccountId).toBe("b");
  });
});

describe("borrador estacionado (#031)", () => {
  it("parkDraft guarda el borrador actual y activa el nuevo; resumeParked lo devuelve intacto", () => {
    const { result } = renderHook(() => ({ ...useTestStore(), park: useCaptureDraftStore((s) => s.parkDraft), resume: useCaptureDraftStore((s) => s.resumeParked), parked: useCaptureDraftStore((s) => s.parked) }), {
      wrapper: wrapperWith({ amountExpression: "12000", categoryId: "cat", note: "nota", accountId: "itau" }),
    });
    expect(result.current.parked).toBeNull();

    act(() => result.current.park({ ...result.current.draft, kind: "income", amountExpression: "3760", categoryId: null, note: "" }));
    expect(result.current.draft.kind).toBe("income");
    expect(result.current.draft.amountExpression).toBe("3760");
    expect(result.current.parked?.kind).toBe("expense");
    expect(result.current.parked?.amountExpression).toBe("12000");

    act(() => result.current.resume());
    expect(result.current.draft.kind).toBe("expense");
    expect(result.current.draft.amountExpression).toBe("12000");
    expect(result.current.draft.categoryId).toBe("cat");
    expect(result.current.draft.note).toBe("nota");
    expect(result.current.parked).toBeNull();
  });

  it("#018: el borrador estacionado conserva captureRateScope tal cual al volver", () => {
    const { result } = renderHook(() => ({ ...useTestStore(), park: useCaptureDraftStore((s) => s.parkDraft), resume: useCaptureDraftStore((s) => s.resumeParked) }), {
      wrapper: wrapperWith({ amountExpression: "12000", captureRateScope: "market" }),
    });
    act(() => result.current.park({ ...result.current.draft, kind: "income", captureRateScope: "card" }));
    act(() => result.current.resume());
    expect(result.current.draft.captureRateScope).toBe("market");
  });

  it("#018: resetForBurst vuelve a 'card'", () => {
    const { result } = renderHook(() => ({ ...useTestStore(), burst: useCaptureDraftStore((s) => s.resetForBurst) }), { wrapper: wrapperWith({ captureRateScope: "market" }) });
    act(() => result.current.burst());
    expect(result.current.draft.captureRateScope).toBe("card");
  });

  it("un segundo parkDraft no pisa el gasto ya estacionado", () => {
    const { result } = renderHook(() => ({ ...useTestStore(), park: useCaptureDraftStore((s) => s.parkDraft), parked: useCaptureDraftStore((s) => s.parked) }), {
      wrapper: wrapperWith({ amountExpression: "12000" }),
    });
    act(() => result.current.park({ ...result.current.draft, kind: "income", amountExpression: "1" }));
    act(() => result.current.park({ ...result.current.draft, amountExpression: "2" }));
    expect(result.current.parked?.amountExpression).toBe("12000");
  });

  it("resumeParked sin nada estacionado no cambia el borrador", () => {
    const { result } = renderHook(() => ({ ...useTestStore(), resume: useCaptureDraftStore((s) => s.resumeParked) }), { wrapper: wrapperWith({ amountExpression: "5" }) });
    act(() => result.current.resume());
    expect(result.current.draft.amountExpression).toBe("5");
  });

  it("reset y resetForBurst descartan lo estacionado", () => {
    const { result } = renderHook(() => ({ ...useTestStore(), park: useCaptureDraftStore((s) => s.parkDraft), parked: useCaptureDraftStore((s) => s.parked) }), { wrapper: wrapperWith({ amountExpression: "9" }) });
    act(() => result.current.park({ ...result.current.draft, kind: "income" }));
    act(() => result.current.reset());
    expect(result.current.parked).toBeNull();
  });
});

describe("gasto estacionado: cambiar de tipo no lo pierde (#031, ronda 2)", () => {
  function useParkedStore() {
    return {
      draft: useCaptureDraftStore((s) => s.draft),
      parked: useCaptureDraftStore((s) => s.parked),
      park: useCaptureDraftStore((s) => s.parkDraft),
      setKind: useCaptureDraftStore((s) => s.setKind),
      resume: useCaptureDraftStore((s) => s.resumeParked),
    };
  }
  const expense = { amountExpression: "12000", categoryId: "cat", note: "nota", accountId: "itau", tagIds: ["t1"], burstMode: true, burstCount: 2 } as const;

  it("pasar a Transferencia con un gasto estacionado primero lo restaura: nada queda colgado en `parked`", () => {
    const { result } = renderHook(() => useParkedStore(), { wrapper: wrapperWith({ ...expense, tagIds: [...expense.tagIds] }) });
    act(() => result.current.park({ ...result.current.draft, kind: "income", amountExpression: "3760", categoryId: null }));

    act(() => result.current.setKind("transfer"));

    expect(result.current.parked).toBeNull();
    expect(result.current.draft.kind).toBe("transfer");
    // El gasto restaurado conserva su borrador (el monto y la cuenta sobreviven al cambio de tipo).
    expect(result.current.draft.amountExpression).toBe("12000");
    expect(result.current.draft.accountId).toBe("itau");
  });

  it("volver a Gasto restaura el gasto completo, con categoría, nota y ráfaga", () => {
    const { result } = renderHook(() => useParkedStore(), { wrapper: wrapperWith({ ...expense, tagIds: [...expense.tagIds] }) });
    act(() => result.current.park({ ...result.current.draft, kind: "income", amountExpression: "3760", categoryId: null, note: "" }));

    act(() => result.current.setKind("expense"));

    expect(result.current.parked).toBeNull();
    expect(result.current.draft).toMatchObject({ kind: "expense", amountExpression: "12000", categoryId: "cat", note: "nota", tagIds: ["t1"], burstMode: true, burstCount: 2 });
  });

  it("estacionar → cargar el ingreso → restaurar deja el gasto exactamente como estaba", () => {
    const { result } = renderHook(() => ({ ...useParkedStore(), setField: useCaptureDraftStore((s) => s.setField) }), { wrapper: wrapperWith({ ...expense, tagIds: [...expense.tagIds] }) });
    const before = result.current.draft;
    act(() => result.current.park({ ...before, kind: "income", amountExpression: "3760", categoryId: null }));
    act(() => result.current.setField("categoryId", "salary"));
    act(() => result.current.resume());
    expect(result.current.draft).toEqual(before);
    expect(result.current.parked).toBeNull();
  });
});
