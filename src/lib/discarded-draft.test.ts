import { afterEach, describe, expect, it, vi } from "vitest";
import { createDiscardedDraftSlot } from "./discarded-draft";

describe("createDiscardedDraftSlot", () => {
  afterEach(() => vi.useRealTimers());

  it("leer no consume el borrador; limpiar sí", () => {
    const slot = createDiscardedDraftSlot<string>();
    expect(slot.peek()).toBeNull();
    slot.stash("a");
    expect(slot.peek()).toBe("a");
    expect(slot.peek()).toBe("a");
    slot.clear();
    expect(slot.peek()).toBeNull();
  });

  it("vence a los 10 s", () => {
    vi.useFakeTimers();
    const slot = createDiscardedDraftSlot<string>();
    slot.stash("a");
    vi.advanceTimersByTime(10_000);
    expect(slot.peek()).toBe("a");
    vi.advanceTimersByTime(1);
    expect(slot.peek()).toBeNull();
  });

  it("cada flujo tiene su propio borrador", () => {
    const a = createDiscardedDraftSlot<string>();
    const b = createDiscardedDraftSlot<string>();
    a.stash("a");
    expect(b.peek()).toBeNull();
  });
});
