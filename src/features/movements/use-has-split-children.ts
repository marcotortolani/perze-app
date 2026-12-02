import { useQuery } from "@tanstack/react-query";
import { getDb } from "@/lib/db/client";
import { transactionSharesRepo } from "@/lib/repos/transaction-shares-repo";

/**
 * ¿El movimiento tiene splits (Dexie) o shares de familia (Supabase)?
 * `undefined` mientras carga o si falla: quien lo usa NO ofrece la acción
 * hasta saberlo, nunca asume "no tiene". Los shares solo se consultan con el
 * módulo `family` activo — sin él no existen y no hay por qué pegarle al
 * servidor.
 */
export function useHasSplitChildren(transactionId: string, enabled: boolean, familyEnabled: boolean): boolean | undefined {
  const { data } = useQuery({
    queryKey: ["transaction-children", transactionId, familyEnabled],
    enabled,
    queryFn: async () => {
      const splits = await getDb().transactionSplits.where("transactionId").equals(transactionId).count();
      if (splits > 0) return true;
      if (!familyEnabled) return false;
      return (await transactionSharesRepo.listForTransaction(transactionId)).length > 0;
    },
  });
  return data;
}
