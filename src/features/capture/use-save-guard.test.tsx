// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { renderHook, act } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CaptureDraftProvider, useCaptureDraftStore } from "@/stores/capture-draft-store";
import { useSaveGuard } from "./use-save-guard";

function wrapper({ children }: { children: ReactNode }) {
  return <CaptureDraftProvider initial={{ amountExpression: "10", categoryId: "cat-1" }}>{children}</CaptureDraftProvider>;
}

// Mismo cableado que el chip de CaptureFlow: guardar con la guardia y, solo
// si guardó, completar (reset del borrador).
function useQuickCategory(save: () => Promise<void>, onError: (e: unknown) => void) {
  const runSave = useSaveGuard(onError);
  const draft = useCaptureDraftStore((s) => s.draft);
  const reset = useCaptureDraftStore((s) => s.reset);
  const onQuickCategory = async () => {
    if (await runSave(save)) reset();
  };
  return { draft, onQuickCategory };
}

describe("useSaveGuard en el chip de categoría", () => {
  it("dos taps en el mismo frame guardan una sola vez", async () => {
    const save = vi.fn(() => new Promise<void>((resolve) => setTimeout(resolve, 10)));
    const { result } = renderHook(() => useQuickCategory(save, vi.fn()), { wrapper });

    await act(async () => {
      await Promise.all([result.current.onQuickCategory(), result.current.onQuickCategory()]);
    });

    expect(save).toHaveBeenCalledTimes(1);
  });

  it("después de terminar permite guardar de nuevo", async () => {
    const save = vi.fn(async () => {});
    const { result } = renderHook(() => useQuickCategory(save, vi.fn()), { wrapper });

    await act(async () => {
      await result.current.onQuickCategory();
    });
    await act(async () => {
      await result.current.onQuickCategory();
    });

    expect(save).toHaveBeenCalledTimes(2);
  });

  it("si guardar falla avisa una vez y deja el borrador intacto", async () => {
    const failure = new Error("boom");
    const save = vi.fn(async () => {
      throw failure;
    });
    const onError = vi.fn();
    const { result } = renderHook(() => useQuickCategory(save, onError), { wrapper });

    await act(async () => {
      await result.current.onQuickCategory();
    });

    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(failure);
    expect(result.current.draft.amountExpression).toBe("10");
    expect(result.current.draft.categoryId).toBe("cat-1");
  });

  it("tras una falla se puede reintentar", async () => {
    const save = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce(undefined);
    const { result } = renderHook(() => useQuickCategory(save, vi.fn()), { wrapper });

    await act(async () => {
      await result.current.onQuickCategory();
    });
    await act(async () => {
      await result.current.onQuickCategory();
    });

    expect(save).toHaveBeenCalledTimes(2);
  });
});
