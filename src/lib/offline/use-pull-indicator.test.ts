// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useSyncActivityStore } from "@/stores/sync-activity-store";
import { PULL_MIN_VISIBLE_MS, PULL_SHOW_DELAY_MS, usePullIndicator } from "./use-pull-indicator";

const setPulling = (v: boolean) => act(() => (v ? useSyncActivityStore.getState().beginPull() : useSyncActivityStore.getState().endPull()));
const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

describe("usePullIndicator", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useSyncActivityStore.setState({ pulls: 0 });
  });
  afterEach(() => vi.useRealTimers());

  it("pull en curso -> visible; termina -> vuelve", () => {
    const { result } = renderHook(() => usePullIndicator());
    expect(result.current).toBe(false);
    setPulling(true);
    advance(PULL_SHOW_DELAY_MS);
    expect(result.current).toBe(true);
    setPulling(false);
    advance(PULL_MIN_VISIBLE_MS);
    expect(result.current).toBe(false);
  });

  it("un pull rápido no se muestra", () => {
    const { result } = renderHook(() => usePullIndicator());
    setPulling(true);
    advance(PULL_SHOW_DELAY_MS - 100);
    setPulling(false);
    advance(PULL_MIN_VISIBLE_MS + PULL_SHOW_DELAY_MS);
    expect(result.current).toBe(false);
  });

  it("una vez visible dura el mínimo aunque el pull termine enseguida", () => {
    const { result } = renderHook(() => usePullIndicator());
    setPulling(true);
    advance(PULL_SHOW_DELAY_MS);
    advance(50);
    setPulling(false);
    advance(PULL_MIN_VISIBLE_MS - 200);
    expect(result.current).toBe(true);
    advance(200);
    expect(result.current).toBe(false);
  });
});
