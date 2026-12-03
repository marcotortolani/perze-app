import { describe, expect, it } from "vitest";
import es from "../../../messages/es.json";
import en from "../../../messages/en.json";
import pt from "../../../messages/pt.json";
import { GeneratedTransactionLockedError } from "@/lib/repos/transactions-repo";
import { InvoicingConflictError } from "./invoice-conflicts";
import { INVOICE_ERROR_CODES, InvoiceError, UndoCollectNotAllowedError, invoiceErrorKey } from "./invoice-errors";

const bundles = { es, en, pt } as const;

describe("invoiceErrorKey — errores tipados de Facturación → i18n", () => {
  it("cada InvoiceError mapea a su código", () => {
    for (const code of INVOICE_ERROR_CODES) expect(invoiceErrorKey(new InvoiceError(code))).toBe(code);
  });

  it("deshacer sin permiso, movimiento bloqueado y conflictos tienen su clave", () => {
    expect(invoiceErrorKey(new UndoCollectNotAllowedError(["u1"]))).toBe("undoNotAllowed");
    expect(invoiceErrorKey(new GeneratedTransactionLockedError("tx", "inv"))).toBe("generatedTransactionLocked");
    expect(invoiceErrorKey(new InvoicingConflictError("keepLocalBlocked"))).toBe("keepLocalBlocked");
    expect(invoiceErrorKey(new InvoicingConflictError("conflictMismatch"))).toBe("conflictMismatch");
  });

  it("un error ajeno no se mapea (la pantalla muestra el genérico)", () => {
    expect(invoiceErrorKey(new Error("boom"))).toBeNull();
    expect(invoiceErrorKey("x")).toBeNull();
  });

  it.each(Object.entries(bundles))("%s: toda clave que se puede devolver existe y no está vacía", (_lang, bundle) => {
    const keys = [...INVOICE_ERROR_CODES, "undoNotAllowed", "generatedTransactionLocked", "keepLocalBlocked", "conflictMismatch", "generatedLockedEdit", "generatedLockedOff", "openInvoice"];
    const errors = bundle.invoicing.errors as Record<string, string>;
    for (const key of keys) expect(errors[key], key).toBeTruthy();
  });

  it("anular una cobrada propone la salida: deshacer el cobro primero", () => {
    expect(es.invoicing.errors.voidCollected).toMatch(/deshacé el cobro/);
  });
});
