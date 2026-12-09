import { describe, expect, it } from "vitest";
import { decideCaller, extractCredentials, isAuthenticatedUser, looksLikeJwt, parseKeyDictionary, safeEqual } from "./auth-core";

const SECRET = "sb_secret_default_example";
const OTHER_SECRET = "sb_secret_cron_example";
const LEGACY = "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.legacysig";
const PUBLISHABLE = "sb_publishable_example";
const USER_JWT = "eyJhbGciOiJFUzI1NiJ9.eyJzdWIiOiJ1c2VyIn0.usersig";

const base = { apiKey: null, bearer: null, systemKeys: [SECRET, OTHER_SECRET, LEGACY] };

describe("decideCaller", () => {
  it("sin credenciales -> unauthenticated", async () => {
    for (const allow of ["system", "system_or_user"] as const) {
      expect(await decideCaller({ ...base, allow })).toEqual({ kind: "unauthenticated" });
    }
  });

  it("apikey con una secret (default u otro nombre) -> system", async () => {
    expect(await decideCaller({ ...base, apiKey: SECRET, allow: "system" })).toEqual({ kind: "system" });
    expect(await decideCaller({ ...base, apiKey: OTHER_SECRET, allow: "system" })).toEqual({ kind: "system" });
  });

  it("Bearer con la secret -> system (camino de los crons)", async () => {
    expect(await decideCaller({ ...base, bearer: SECRET, allow: "system" })).toEqual({ kind: "system" });
  });

  it("Bearer con la service_role legacy -> system; sin ella en systemKeys -> unauthenticated", async () => {
    expect(await decideCaller({ ...base, bearer: LEGACY, allow: "system" })).toEqual({ kind: "system" });
    expect(await decideCaller({ ...base, systemKeys: [SECRET], bearer: LEGACY, allow: "system" })).toEqual({ kind: "unauthenticated" });
  });

  it("la publishable en apikey o Bearer -> unauthenticated", async () => {
    for (const allow of ["system", "system_or_user"] as const) {
      expect(await decideCaller({ ...base, apiKey: PUBLISHABLE, allow })).toEqual({ kind: "unauthenticated" });
      expect(await decideCaller({ ...base, bearer: PUBLISHABLE, allow })).toEqual({ kind: "unauthenticated" });
    }
  });

  it("JWT no de sistema: verify_user solo con system_or_user", async () => {
    expect(await decideCaller({ ...base, bearer: USER_JWT, allow: "system_or_user" })).toEqual({ kind: "verify_user", token: USER_JWT });
    expect(await decideCaller({ ...base, bearer: USER_JWT, allow: "system" })).toEqual({ kind: "unauthenticated" });
  });

  it("I6: apikey publishable (no matchea) + Bearer JWT de usuario", async () => {
    expect(await decideCaller({ ...base, apiKey: PUBLISHABLE, bearer: USER_JWT, allow: "system_or_user" })).toEqual({
      kind: "verify_user",
      token: USER_JWT,
    });
    expect(await decideCaller({ ...base, apiKey: PUBLISHABLE, bearer: USER_JWT, allow: "system" })).toEqual({ kind: "unauthenticated" });
  });

  it("Bearer vacío -> unauthenticated", async () => {
    const { bearer } = extractCredentials(new Headers({ Authorization: "Bearer " }));
    expect(await decideCaller({ ...base, bearer, allow: "system_or_user" })).toEqual({ kind: "unauthenticated" });
  });

  it("systemKeys vacío o con '' y credencial vacía -> unauthenticated ('' === '' no autoriza)", async () => {
    expect(await decideCaller({ apiKey: "", bearer: "", systemKeys: [], allow: "system" })).toEqual({ kind: "unauthenticated" });
    expect(await decideCaller({ apiKey: "", bearer: "", systemKeys: [""], allow: "system" })).toEqual({ kind: "unauthenticated" });
  });
});

describe("extractCredentials", () => {
  it("lee apikey y Bearer", () => {
    expect(extractCredentials(new Headers({ apikey: "a", Authorization: "Bearer b" }))).toEqual({ apiKey: "a", bearer: "b" });
    expect(extractCredentials(new Headers())).toEqual({ apiKey: null, bearer: null });
  });
});

describe("looksLikeJwt", () => {
  it("tres segmentos base64url", () => {
    expect(looksLikeJwt(USER_JWT)).toBe(true);
    expect(looksLikeJwt(PUBLISHABLE)).toBe(false);
  });
});

describe("parseKeyDictionary", () => {
  it("devuelve los valores string no vacíos", () => {
    expect(parseKeyDictionary(JSON.stringify({ default: "a", cron: "b", empty: "", n: 1, o: {} }))).toEqual(["a", "b"]);
  });
  it("JSON inválido o forma inesperada -> [] sin tirar", () => {
    expect(parseKeyDictionary("{no")).toEqual([]);
    expect(parseKeyDictionary(undefined)).toEqual([]);
    expect(parseKeyDictionary('["a"]')).toEqual([]);
    expect(parseKeyDictionary("null")).toEqual([]);
  });
});

describe("safeEqual", () => {
  it("iguales, distintos, distinto largo y vacío", async () => {
    expect(await safeEqual("abc", "abc")).toBe(true);
    expect(await safeEqual("abc", "abd")).toBe(false);
    expect(await safeEqual("abc", "abcd")).toBe(false);
    expect(await safeEqual("", "")).toBe(false);
    expect(await safeEqual("abc", "")).toBe(false);
  });
});

describe("isAuthenticatedUser", () => {
  it("exige id y role authenticated", () => {
    expect(isAuthenticatedUser({ id: "u1", role: "authenticated" })).toBe(true);
    expect(isAuthenticatedUser({ role: "authenticated" })).toBe(false);
    expect(isAuthenticatedUser({ id: "u1", role: "anon" })).toBe(false);
    expect(isAuthenticatedUser({ id: "u1", role: "service_role" })).toBe(false);
    expect(isAuthenticatedUser(null)).toBe(false);
  });
});
