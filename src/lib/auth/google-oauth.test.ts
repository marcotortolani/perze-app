import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  buildGoogleAuthUrl,
  decodeGoogleOAuthCookie,
  encodeGoogleOAuthCookie,
  googleRedirectUri,
  randomToken,
  safeEqual,
} from "./google-oauth";

describe("google-oauth helpers", () => {
  it("el redirect_uri cuelga del origen propio", () => {
    expect(googleRedirectUri("https://perze.tortolani.cc")).toBe("https://perze.tortolani.cc/auth/google/callback");
  });

  it("buildGoogleAuthUrl: code flow, scope, select_account y nonce hasheado (SHA-256 hex)", () => {
    const url = new URL(buildGoogleAuthUrl({ clientId: "cid", origin: "https://test.perze.tortolani.cc", state: "st", nonce: "raw-nonce" }));
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(url.searchParams.get("client_id")).toBe("cid");
    expect(url.searchParams.get("redirect_uri")).toBe("https://test.perze.tortolani.cc/auth/google/callback");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("scope")).toBe("openid email profile");
    expect(url.searchParams.get("prompt")).toBe("select_account");
    expect(url.searchParams.get("state")).toBe("st");
    expect(url.searchParams.get("nonce")).toBe(createHash("sha256").update("raw-nonce").digest("hex"));
    expect(url.toString()).not.toContain("raw-nonce");
  });

  it("la cookie hace roundtrip y rechaza basura", () => {
    const value = { state: "s", nonce: "n", next: "/accounts" };
    expect(decodeGoogleOAuthCookie(encodeGoogleOAuthCookie(value))).toEqual(value);
    expect(decodeGoogleOAuthCookie(null)).toBeNull();
    expect(decodeGoogleOAuthCookie("no-es-base64-json")).toBeNull();
    expect(decodeGoogleOAuthCookie(encodeGoogleOAuthCookie({ state: "", nonce: "n", next: "/" }))).toBeNull();
  });

  it("safeEqual compara en tiempo constante, sin aceptar largos distintos", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
  });

  it("randomToken no repite", () => {
    expect(randomToken()).not.toBe(randomToken());
    expect(randomToken().length).toBeGreaterThanOrEqual(43);
  });
});
