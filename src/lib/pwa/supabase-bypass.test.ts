import { describe, expect, it } from "vitest";
import { isSupabaseRequest, supabaseOriginOf } from "./supabase-bypass";

const SELF = "https://perze.app";

describe("supabaseOriginOf", () => {
  it("devuelve el origen sin path", () => {
    expect(supabaseOriginOf("https://abc.supabase.co/rest/v1")).toBe("https://abc.supabase.co");
  });
  it("devuelve null sin valor o inválido", () => {
    expect(supabaseOriginOf(undefined)).toBeNull();
    expect(supabaseOriginOf("")).toBeNull();
    expect(supabaseOriginOf("no es url")).toBeNull();
  });
});

describe("isSupabaseRequest", () => {
  it("reconoce *.supabase.co sin origen configurado", () => {
    expect(isSupabaseRequest(new URL("https://abc.supabase.co/rest/v1/households"), null, SELF)).toBe(true);
  });
  it("reconoce el origen configurado de un self-host con otro dominio", () => {
    const origin = "https://db.mi-dominio.com";
    expect(isSupabaseRequest(new URL("https://db.mi-dominio.com/anything"), origin, SELF)).toBe(true);
  });
  it("reconoce prefijos de path de otro dominio no configurado", () => {
    expect(isSupabaseRequest(new URL("https://otro.com/auth/v1/token"), null, SELF)).toBe(true);
  });
  it("nunca toca el mismo origen, ni siquiera con path parecido", () => {
    expect(isSupabaseRequest(new URL(`${SELF}/rest/v1/x`), `${SELF}`, SELF)).toBe(false);
  });
  it("no toca otros orígenes (fuentes, FX, etc.)", () => {
    expect(isSupabaseRequest(new URL("https://fonts.gstatic.com/s/inter.woff2"), "https://abc.supabase.co", SELF)).toBe(false);
  });
});
