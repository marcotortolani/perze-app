import { afterEach, describe, expect, it, vi } from "vitest";
import { withSyncLock } from "./sync-mutex";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("withSyncLock", () => {
  it("TEC-07 — toma navigator.locks cuando existe", async () => {
    const request = vi.fn((_name: string, cb: () => Promise<unknown>) => cb());
    vi.stubGlobal("navigator", { locks: { request } });

    await expect(withSyncLock(async () => 42)).resolves.toBe(42);

    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0]?.[0]).toBe("perze-sync");
  });

  it("TEC-07 — sin navigator.locks cae al lock en memoria y serializa", async () => {
    vi.stubGlobal("navigator", {});
    const order: string[] = [];
    const a = withSyncLock(async () => {
      order.push("a-start");
      await new Promise((r) => setTimeout(r, 10));
      order.push("a-end");
    });
    const b = withSyncLock(async () => {
      order.push("b");
    });
    await Promise.all([a, b]);
    expect(order).toEqual(["a-start", "a-end", "b"]);
  });

  it("propaga el error al caller sin envenenar la cola", async () => {
    vi.stubGlobal("navigator", {});
    await expect(withSyncLock(async () => { throw new Error("x"); })).rejects.toThrow("x");
    await expect(withSyncLock(async () => "ok")).resolves.toBe("ok");
  });
});
