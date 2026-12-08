import { describe, expect, it } from "vitest";
import { isDevPasswordLoginEnabled, isTestEnv, supabaseRefFromUrl } from "./perze-env";

describe("isTestEnv", () => {
  it("solo 'dev' activa el modo TEST", () => {
    expect(isTestEnv("dev")).toBe(true);
    expect(isTestEnv(undefined)).toBe(false);
    expect(isTestEnv("")).toBe(false);
    expect(isTestEnv("prod")).toBe(false);
    expect(isTestEnv("DEV")).toBe(false);
  });
});

describe("isDevPasswordLoginEnabled", () => {
  it("exige next dev Y entorno TEST", () => {
    expect(isDevPasswordLoginEnabled("development", "dev")).toBe(true);
  });
  it("nunca en un build de producción o preview, aunque apunte a TEST", () => {
    expect(isDevPasswordLoginEnabled("production", "dev")).toBe(false);
    expect(isDevPasswordLoginEnabled("test", "dev")).toBe(false);
  });
  it("nunca en dev contra producción", () => {
    expect(isDevPasswordLoginEnabled("development", undefined)).toBe(false);
    expect(isDevPasswordLoginEnabled("development", "prod")).toBe(false);
  });
});

describe("supabaseRefFromUrl", () => {
  it("extrae el ref del host", () => {
    expect(supabaseRefFromUrl("https://abcdefgh.supabase.co")).toBe("abcdefgh");
  });
  it("devuelve el host si no es supabase.co, null si no hay URL válida", () => {
    expect(supabaseRefFromUrl("http://localhost:54321")).toBe("localhost");
    expect(supabaseRefFromUrl(undefined)).toBeNull();
    expect(supabaseRefFromUrl("no es url")).toBeNull();
  });
});
