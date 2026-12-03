"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { useCurrentHousehold } from "@/hooks/use-current-household";
import { getDb } from "@/lib/db/client";
import { GeneratedTransactionLockedError } from "@/lib/repos/transactions-repo";

/**
 * C10 — el repo rechaza editar o borrar un movimiento que generó una factura; acá se le dice a la persona
 * por qué y adónde ir. Devuelve `true` si el error era ese (ya avisado: el llamador corta sin más) y
 * `false` si es otro y le toca a él.
 *
 * Con Facturación prendida el aviso lleva el número y un link a la factura; apagada, no hay a dónde
 * mandarla (la pantalla no existe), así que dice cómo desbloquearlo. Va aparte de las pantallas de
 * Facturación a propósito: lo usan los movimientos, que existen con el módulo apagado.
 */
export function useGeneratedLockNotice() {
  const t = useTranslations();
  const router = useRouter();
  const { data: household } = useCurrentHousehold();

  return async (error: unknown): Promise<boolean> => {
    if (!(error instanceof GeneratedTransactionLockedError)) return false;
    if (!household?.enabledModules.includes("invoicing")) {
      toast(t("invoicing.errors.generatedLockedOff"));
      return true;
    }
    // La factura puede no estar todavía en este dispositivo: sin número, el aviso genérico igual lleva el link.
    const number = (await getDb().invoices.get(error.invoiceId))?.number?.trim();
    toast(number ? t("invoicing.errors.generatedLockedEdit", { number }) : t("invoicing.errors.generatedTransactionLocked"), {
      duration: 6000,
      action: { label: t("invoicing.errors.openInvoice"), onClick: () => router.push(`/invoices?invoice=${error.invoiceId}`) },
    });
    return true;
  };
}
