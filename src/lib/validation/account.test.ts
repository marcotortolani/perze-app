import { describe, expect, it } from "vitest";
import { accountKindSchema } from "./account";
import { ACCOUNT_KIND_ICON, ACCOUNT_KIND_MESSAGE_KEY } from "../reference/account-kind-labels";
import es from "../../../messages/es.json";

describe("accountKindSchema (C17)", () => {
  it("acepta payable: lo crea invoicesRepo y la validación del alta no la rechaza", () => {
    expect(accountKindSchema.safeParse("payable").success).toBe(true);
  });

  it("sigue rechazando un tipo desconocido", () => {
    expect(accountKindSchema.safeParse("mortgage").success).toBe(false);
  });
});

describe("account-kind-labels", () => {
  it("cubre todos los tipos del schema con clave de i18n existente e ícono", () => {
    for (const kind of accountKindSchema.options) {
      expect(ACCOUNT_KIND_ICON[kind]).toBeTruthy();
      const key = ACCOUNT_KIND_MESSAGE_KEY[kind].replace("reference.accountKind.", "");
      expect((es.reference.accountKind as Record<string, string>)[key]).toBeTruthy();
    }
  });
});
