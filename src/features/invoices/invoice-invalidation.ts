import type { QueryKey } from "@tanstack/react-query";

/**
 * Qué queries se invalidan tras cobrar, deshacer, rehacer o anular. Cobrar crea y borra movimientos (las
 * patas), mueve el saldo de la cuenta de cobro y de los pasivos `payable` (cuentas), y cambia la factura y
 * sus resúmenes: si falta una, una pantalla queda con el saldo o la lista de antes del cobro.
 * Las keys son prefijos: también cubren las variantes por estado (`["invoices", hh, status]`).
 */
export function invoiceInvalidationKeys(householdId: string): QueryKey[] {
  return [
    ["invoices", householdId],
    ["invoice"],
    ["invoice-legs"],
    ["invoice-legs-check"],
    ["invoice-sync"],
    ["invoice-sync-map"],
    ["invoice-partners", householdId],
    ["invoice-partner"],
    // Movimientos generados (patas) y su detalle.
    ["transactions", householdId],
    ["transaction"],
    // Las patas llevan el tag del cliente y la categoría "Facturación" (se crea en el primer cobro).
    ["transaction-tags"],
    ["categories", householdId],
    // Cuentas y saldos, incluidos los pasivos de Facturación (kind `payable`).
    ["accounts", householdId],
    ["account"],
  ];
}
