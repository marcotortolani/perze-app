import { beforeEach, describe, expect, it, vi } from "vitest";

const envMock = vi.hoisted(() => ({}) as { NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?: string; NEXT_PUBLIC_SUPABASE_ANON_KEY?: string });
vi.mock("@/env", () => ({ env: envMock }));

import { supabasePublishableKey } from "./keys";

describe("supabasePublishableKey", () => {
  beforeEach(() => {
    delete envMock.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    delete envMock.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  });

  it("prefiere la publishable sobre la anon legacy", () => {
    envMock.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_x";
    envMock.NEXT_PUBLIC_SUPABASE_ANON_KEY = "legacy-anon";
    expect(supabasePublishableKey()).toBe("sb_publishable_x");
  });

  it("cae a la anon cuando no hay publishable", () => {
    envMock.NEXT_PUBLIC_SUPABASE_ANON_KEY = "legacy-anon";
    expect(supabasePublishableKey()).toBe("legacy-anon");
  });

  it("falla con un mensaje que nombra las dos variables si no hay ninguna", () => {
    expect(() => supabasePublishableKey()).toThrow(/PUBLISHABLE_KEY.*ANON_KEY/);
  });
});
