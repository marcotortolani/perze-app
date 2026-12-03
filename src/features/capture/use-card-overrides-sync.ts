"use client";

import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { fxRepo } from "@/lib/repos/fx-repo";

/**
 * #018 — al abrir el paso de monto con una tarjeta en moneda cruzada, trae en
 * segundo plano las tasas de tarjeta que otro dispositivo pudo cargar. No
 * bloquea nada: `syncCardOverrides` deduplica por hogar y día (TTL 2 min), así
 * una ráfaga no repite la consulta. Al volver invalida la tasa sugerida salvo
 * que el usuario ya haya tocado la tasa (no se le pisa lo que escribió).
 */
export function useCardOverridesSync({
  householdId,
  enabled,
  day,
  rateTouched,
}: {
  householdId: string | undefined;
  enabled: boolean;
  day: string;
  rateTouched: boolean;
}): void {
  const queryClient = useQueryClient();
  const rateTouchedRef = useRef(rateTouched);
  useEffect(() => {
    rateTouchedRef.current = rateTouched;
  }, [rateTouched]);

  useEffect(() => {
    if (!enabled || !householdId) return;
    let cancelled = false;
    fxRepo
      .syncCardOverrides(householdId, { day })
      .then(() => {
        if (!cancelled && !rateTouchedRef.current) void queryClient.invalidateQueries({ queryKey: ["fx-suggested-rate"] });
      })
      .catch(() => undefined); // sin red: sigue con lo local
    return () => {
      cancelled = true;
    };
  }, [enabled, householdId, day, queryClient]);
}
