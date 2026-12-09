"use client";

import { useRef } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Modal, useModalClose, type ModalDismissHandler, type ModalDismissRef } from "@/components/modal";
import { Skeleton } from "@/design-system";
import { AccountFormFlow } from "@/features/accounts/AccountFormFlow";
import { useCurrentHousehold } from "@/hooks/use-current-household";
import { useEffectiveUserId } from "@/hooks/use-current-user";
import { useInvalidateAccounts } from "@/hooks/use-accounts";
import type { AccountRow } from "@/lib/db/schema";

/**
 * Intercepta `/accounts/new` en navegación blanda desde dentro de
 * `/accounts`, para que crear una cuenta se dibuje como modal encima de la
 * lista en vez de reemplazar la pantalla. Mismo patrón que `@modal/(.)add`:
 * `router.back()` en vez de `router.push`, para no re-fetchear la lista de
 * abajo al cerrar.
 *
 * (Antes esta nota explicaba además que sin este archivo el interceptor
 * `accounts/@detail/(.)[id]` reclamaba "new" como si fuera un id de cuenta.
 * Ese interceptor ya no existe: el detalle de cuenta pasó a ser un search
 * param, ver `(app)/accounts/page.tsx`.)
 */
export default function InterceptedNewAccountPage() {
  const router = useRouter();
  const t = useTranslations();
  const dismissRef = useRef<ModalDismissHandler>(() => "close");
  const { data: household } = useCurrentHousehold();
  // `useEffectiveUserId`: con el hook crudo, `userId` queda en `null` para
  // siempre en modo demo (nunca hay sesión de Supabase) y el `return null`
  // de abajo deja el modal VACÍO — se abre la URL y no se dibuja nada.
  const userId = useEffectiveUserId();
  const invalidateAccounts = useInvalidateAccounts(household?.id);

  // La ventana abre ya con su alto final; mientras carga el hogar, un esqueleto en vez de nada.
  if (!household || !userId) {
    return (
      <Modal height="fixed" title={t("accounts.form.newTitle")}>
        <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: "16px var(--screen-padding)" }} role="status" aria-label={t("common.loading")}>
          <Skeleton height={84} radius={16} />
          <Skeleton height={84} radius={16} />
          <Skeleton height={84} radius={16} />
        </div>
      </Modal>
    );
  }

  return (
    <Modal height="fixed" title={t("accounts.form.newTitle")} onDismiss={(source) => dismissRef.current(source)}>
      <InterceptedNewAccountInner dismissRef={dismissRef} householdId={household.id} userId={userId} onSaved={(account) => {
        invalidateAccounts();
        router.replace(`/accounts?account=${account.id}`);
      }} />
    </Modal>
  );
}

/** `useModalClose()` necesita estar debajo de `<Modal>` en el árbol — ver la misma nota en `@modal/(.)add/page.tsx`. */
function InterceptedNewAccountInner({
  householdId,
  userId,
  onSaved,
  dismissRef,
}: {
  householdId: string;
  userId: string;
  onSaved: (account: AccountRow) => void;
  dismissRef: ModalDismissRef;
}) {
  const closeModal = useModalClose();
  return <AccountFormFlow householdId={householdId} userId={userId} onClose={closeModal} onSaved={onSaved} dismissRef={dismissRef} />;
}
