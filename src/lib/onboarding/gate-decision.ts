/**
 * Decisión pura del gate, separada para poder testearla sin montar el árbol.
 * `userId`: `undefined` = auth cargando, `null` = sin sesión.
 */
export function gateDecision(input: { ready: boolean; hasHousehold: boolean; userId: string | null | undefined; demo: boolean }): { blocked: boolean; orphanDemo: boolean } {
  const { ready, hasHousehold, userId, demo } = input;
  const orphanDemo = demo && !hasHousehold;
  const blocked = ready && (!hasHousehold || (userId === null && !demo));
  return { blocked, orphanDemo };
}
