"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { InvoiceStatus } from "@/lib/db/schema";
import { invoicesRepo } from "@/lib/repos/invoices-repo";
import { invoicePartnersRepo } from "@/lib/repos/invoice-partners-repo";
import { invoiceInvalidationKeys } from "@/features/invoices/invoice-invalidation";
import { invoiceSyncStates, invoiceSyncStatus } from "@/features/invoices/invoice-sync-status";

export function invoicesKey(householdId: string, status?: InvoiceStatus) {
  return status === undefined ? (["invoices", householdId] as const) : (["invoices", householdId, status] as const);
}

export function invoiceKey(id: string) {
  return ["invoice", id] as const;
}

export function invoiceLegsKey(invoiceId: string) {
  return ["invoice-legs", invoiceId] as const;
}

export function invoiceLegsCheckKey(invoiceId: string) {
  return ["invoice-legs-check", invoiceId] as const;
}

export function invoiceSyncKey(invoiceId: string) {
  return ["invoice-sync", invoiceId] as const;
}

export function invoicePartnersKey(householdId: string, includeArchived: boolean) {
  return ["invoice-partners", householdId, includeArchived] as const;
}

export function invoicePartnerKey(id: string) {
  return ["invoice-partner", id] as const;
}

export function useInvoices(householdId: string | undefined, status?: InvoiceStatus) {
  return useQuery({
    queryKey: invoicesKey(householdId ?? "", status),
    queryFn: () => invoicesRepo.list(householdId!, status === undefined ? {} : { status }),
    enabled: !!householdId,
  });
}

export function useInvoice(id: string | undefined) {
  return useQuery({
    queryKey: invoiceKey(id ?? ""),
    queryFn: () => invoicesRepo.get(id!),
    enabled: !!id,
  });
}

/** Patas vivas generadas por el cobro. */
export function useInvoiceLegs(invoiceId: string | undefined) {
  return useQuery({
    queryKey: invoiceLegsKey(invoiceId ?? ""),
    queryFn: () => invoicesRepo.listLegs(invoiceId!),
    enabled: !!invoiceId,
  });
}

/** ¿Las patas vivas coinciden con lo esperado? Si no, el detalle ofrece "Rehacer cobro". */
export function useInvoiceLegsCheck(invoiceId: string | undefined) {
  return useQuery({
    queryKey: invoiceLegsCheckKey(invoiceId ?? ""),
    queryFn: () => invoicesRepo.checkLegs(invoiceId!),
    enabled: !!invoiceId,
  });
}

/** C06 — estado de sync del cobro (lee el outbox). Se refresca solo mientras hay algo en camino. */
export function useInvoiceSyncStatus(invoiceId: string | undefined) {
  return useQuery({
    queryKey: invoiceSyncKey(invoiceId ?? ""),
    queryFn: () => invoiceSyncStatus(invoiceId!),
    enabled: !!invoiceId,
    refetchInterval: (query) => (query.state.data && query.state.data.state !== "synced" ? 5_000 : false),
  });
}

/** Estado de sync por factura para la lista: una sola lectura del outbox, no una por fila. */
export function useInvoiceSyncMap() {
  return useQuery({
    queryKey: ["invoice-sync-map"] as const,
    queryFn: invoiceSyncStates,
    refetchInterval: (query) => (query.state.data && Object.keys(query.state.data).length > 0 ? 5_000 : false),
  });
}

export function useInvoicePartners(householdId: string | undefined, includeArchived = false) {
  return useQuery({
    queryKey: invoicePartnersKey(householdId ?? "", includeArchived),
    queryFn: () => invoicePartnersRepo.list(householdId!, { includeArchived }),
    enabled: !!householdId,
  });
}

export function useInvoicePartner(id: string | undefined) {
  return useQuery({
    queryKey: invoicePartnerKey(id ?? ""),
    queryFn: () => invoicePartnersRepo.get(id!),
    enabled: !!id,
  });
}

/** Cobrar, deshacer, rehacer y anular tocan facturas, movimientos, cuentas y pasivos: se invalida todo junto. */
export function useInvalidateInvoices(householdId: string | undefined) {
  const queryClient = useQueryClient();
  return () => {
    if (!householdId) return;
    for (const queryKey of invoiceInvalidationKeys(householdId)) {
      queryClient.invalidateQueries({ queryKey, refetchType: "all" });
    }
  };
}
