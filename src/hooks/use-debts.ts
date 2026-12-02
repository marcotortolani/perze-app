"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { debtsRepo } from "@/lib/repos/debts-repo";

export function debtsKey(householdId: string) {
  return ["debts", householdId] as const;
}

export function useDebts(householdId: string | undefined) {
  return useQuery({
    queryKey: debtsKey(householdId ?? ""),
    queryFn: () => debtsRepo.listByHousehold(householdId!),
    enabled: !!householdId,
  });
}

/** Cronogramas de todas las deudas dadas (una consulta) — para el pendiente de cada fila de la lista. */
export function useDebtSchedules(debtIds: readonly string[]) {
  const key = [...debtIds].sort().join(",");
  return useQuery({
    queryKey: ["debt-schedules", key],
    queryFn: () => debtsRepo.listScheduleByDebts(debtIds),
    enabled: debtIds.length > 0,
  });
}

export function useDebtsByAccount(accountId: string | undefined) {
  return useQuery({
    queryKey: ["debts-by-account", accountId ?? ""],
    queryFn: () => debtsRepo.listByAccount(accountId!),
    enabled: !!accountId,
  });
}

export function useDebt(id: string | undefined) {
  return useQuery({
    queryKey: ["debt", id ?? ""],
    queryFn: () => debtsRepo.get(id!),
    enabled: !!id,
  });
}

export function useDebtSchedule(debtId: string | undefined) {
  return useQuery({
    queryKey: ["debt-schedule", debtId ?? ""],
    queryFn: () => debtsRepo.listSchedule(debtId!),
    enabled: !!debtId,
  });
}

export function useInvalidateDebts(householdId: string | undefined) {
  const queryClient = useQueryClient();
  return () => {
    if (!householdId) return;
    queryClient.invalidateQueries({ queryKey: debtsKey(householdId), refetchType: "all" });
    // Por prefijo: alcanza `["debts-by-account", accountId]` (que nadie invalidaba) y los cronogramas de la lista.
    queryClient.invalidateQueries({ queryKey: ["debts-by-account"], refetchType: "all" });
    queryClient.invalidateQueries({ queryKey: ["debt-schedules"], refetchType: "all" });
  };
}

/** Invalida una deuda puntual + su cronograma — usado por la edición y por marcar/desmarcar una cuota a mano. */
export function useInvalidateDebt(id: string | undefined) {
  const queryClient = useQueryClient();
  return () => {
    if (!id) return;
    queryClient.invalidateQueries({ queryKey: ["debt-schedules"], refetchType: "all" });
    queryClient.invalidateQueries({ queryKey: ["debt", id], refetchType: "all" });
    queryClient.invalidateQueries({ queryKey: ["debt-schedule", id], refetchType: "all" });
  };
}
