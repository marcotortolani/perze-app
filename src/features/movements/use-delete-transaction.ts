import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { useInvalidateAfterTransactionWrite } from "@/hooks/use-transactions";
import { useGeneratedLockNotice } from "@/features/invoices/use-generated-lock-notice";
import { transactionsRepo } from "@/lib/repos/transactions-repo";

/**
 * Borra un movimiento y ofrece "Deshacer" por sonner — el mismo par
 * `softDelete`/`restore` estaba copiado en `/transactions` (lista) y
 * `/transactions/[id]` (detalle); acá vive una sola vez para que el swipe
 * del home lo reuse sin triplicarlo de nuevo.
 */
export function useDeleteTransactionWithUndo(householdId: string | undefined) {
  const t = useTranslations();
  const invalidateTransactions = useInvalidateAfterTransactionWrite(householdId);
  const noticeIfGenerated = useGeneratedLockNotice();

  /** `false` si no se borró: un movimiento que generó una factura no se borra desde acá (C10), se avisa por qué. */
  return async (id: string): Promise<boolean> => {
    try {
      await transactionsRepo.softDelete(id);
    } catch (error) {
      if (!(await noticeIfGenerated(error))) throw error;
      // El swipe ya sacó la fila de la vista: se vuelve a leer para que reaparezca.
      invalidateTransactions();
      return false;
    }
    invalidateTransactions();
    toast(t("transactions.list.deleted"), {
      duration: 5000,
      action: {
        label: t("transactions.list.undo"),
        onClick: async () => {
          await transactionsRepo.restore(id);
          invalidateTransactions();
        },
      },
    });
    return true;
  };
}
