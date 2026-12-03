import { describe, expect, it } from "vitest";
import { mapAuthError } from "./auth-error";

/** UX-08 — el error de Supabase Auth se traduce a una clave i18n; nunca se muestra `error.message`. */

describe("mapAuthError", () => {
  it("rate limit de mails por code", () => {
    expect(mapAuthError({ code: "over_email_send_rate_limit", status: 429, message: "email rate limit exceeded" })).toBe("rateLimit");
  });

  it("rate limit por status 429 aunque no haya code", () => {
    expect(mapAuthError({ status: 429, message: "x" })).toBe("rateLimit");
  });

  it("rate limit de requests", () => {
    expect(mapAuthError({ code: "over_request_rate_limit" })).toBe("rateLimit");
  });

  it("otp_expired", () => {
    expect(mapAuthError({ code: "otp_expired", status: 403 })).toBe("otpExpired");
  });

  it("código incorrecto", () => {
    expect(mapAuthError({ code: "validation_failed", status: 422 })).toBe("invalidCode");
    expect(mapAuthError({ status: 403, message: "Token has expired or is invalid" })).toBe("invalidCode");
  });

  it("error de red: AuthRetryableFetchError", () => {
    expect(mapAuthError({ name: "AuthRetryableFetchError", status: 0, message: "Failed to fetch" })).toBe("network");
  });

  it("error de red: TypeError de fetch", () => {
    expect(mapAuthError(new TypeError("Failed to fetch"))).toBe("network");
    expect(mapAuthError(new TypeError("NetworkError when attempting to fetch resource."))).toBe("network");
  });

  it("error de red: status 0 sin code", () => {
    expect(mapAuthError({ status: 0 })).toBe("network");
  });

  it("la red gana sobre un mensaje que diga 'invalid'", () => {
    expect(mapAuthError({ name: "AuthRetryableFetchError", message: "invalid response" })).toBe("network");
  });

  it("genérico para lo desconocido", () => {
    expect(mapAuthError({ status: 500, code: "unexpected_failure" })).toBe("generic");
    expect(mapAuthError(null)).toBe("generic");
    expect(mapAuthError("boom")).toBe("generic");
    expect(mapAuthError(new Error("algo"))).toBe("generic");
  });
});
