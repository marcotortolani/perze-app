"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { EmptyState, usePageHeader } from "@/design-system";
import { Modal } from "@/components/modal";
import { MasterDetailSplit } from "@/components/master-detail-split";
import { useIsDesktop, SPLIT_BREAKPOINT } from "@/hooks/use-is-desktop";
import { useAccount } from "@/hooks/use-accounts";
import { AccountsListContent } from "./AccountsListContent";
import { AccountDetailContent } from "./AccountDetailContent";

/**
 * Registra el header del shell para el detalle abierto en desktop (título =
 * nombre de la cuenta, más el botón de volver que la deselecciona).
 *
 * Vive en un componente propio, montado solo cuando corresponde, porque
 * `usePageHeader` no se puede llamar condicionalmente y porque
 * `AccountsListContent` también lo llama: los dos escriben el mismo config en
 * cada render, sin cleanup (ver `design-system/nav/page-header-context.tsx`),
 * así que gana el último efecto en correr. Montado DESPUÉS de la lista en el
 * JSX, ese último es este — que es lo que se quiere cuando hay una cuenta
 * seleccionada. En mobile no se monta: ahí el detalle va adentro de `Modal`,
 * que tapa el header del shell y dibuja su propio botón de volver.
 */
function DetailHeaderBridge({ title, backLabel, onClose }: { title: string | undefined; backLabel: string; onClose: () => void }) {
  usePageHeader({ onBack: onClose, backLabel, ...(title ? { title } : {}) });
  return null;
}

/**
 * E1 + E2 — lista de cuentas y detalle de la cuenta seleccionada.
 *
 * El detalle se selecciona con un search param (`/accounts?account=<id>`),
 * NO con una ruta propia. Antes era `/accounts/[id]` interceptado por un slot
 * paralelo `@detail`, y eso traía dos problemas:
 *
 * 1. Next.js 16 tiene un bug abierto (vercel/next.js#91265) por el que las
 *    rutas interceptoras acumulan un marcador `(.)` en cada actualización de
 *    HMR. Después de un rato de desarrollo la ruta quedaba como
 *    `/accounts/(.)(.)…(.)<uuid>`, el server tiraba `Invalid interception
 *    route` y Next forzaba una recarga completa de página — que es lo que se
 *    veía como "la UI da un golpe al cambiar de cuenta" y, encadenado, como
 *    un spinner de carga en loop del que no se salía sin recargar a mano.
 * 2. Seleccionar una cuenta era una navegación de ruta, con todo el
 *    desmontaje de layout que eso implica, aunque visualmente solo cambiara
 *    una columna.
 *
 * Con un param, seleccionar una cuenta es un cambio de estado en la misma
 * pantalla: la lista nunca se desmonta (conserva su scroll) y no hay ninguna
 * ruta interceptora que pueda acumular nada.
 *
 * Se abre con `push` (no `replace`) para que el botón atrás del navegador —y
 * el de Android en la PWA— cierre el detalle, que es el gesto con el que la
 * gente espera cerrarlo. Cerrar es siempre `router.back()`, simétrico.
 */
export default function AccountsPage() {
  const t = useTranslations();
  const router = useRouter();
  const searchParams = useSearchParams();
  const isSplit = useIsDesktop(SPLIT_BREAKPOINT);
  // Entre 1024 y 1279 el detalle es una ventana con título; en mobile la cabecera queda como estaba (#129).
  const isWindow = useIsDesktop();

  const accountId = searchParams.get("account");
  // Misma query key que usa el detalle — sale del cache, no es un fetch extra.
  const { data: account } = useAccount(accountId ?? undefined);

  const list = <AccountsListContent activeId={accountId ?? undefined} headerEnabled={!(isSplit && accountId)} />;
  // `key`: al cambiar de cuenta se remonta el detalle, así el estado local
  // (el sheet de pagar tarjeta) no se arrastra de una cuenta a la otra.
  const detail = accountId ? <AccountDetailContent key={accountId} id={accountId} /> : null;

  if (!isSplit) {
    return (
      <>
        {list}
        {detail ? <Modal contained title={isWindow ? account?.name : undefined}>{detail}</Modal> : null}
      </>
    );
  }

  return (
    <>
      <MasterDetailSplit
        left={list}
        right={detail ?? <EmptyState message={t("accountsPage.detail.selectPrompt")} />}
        transitionKey={accountId ?? "__empty"}
      />
      {accountId ? <DetailHeaderBridge title={account?.name} backLabel={t("accountsPage.detail.back")} onClose={() => router.back()} /> : null}
    </>
  );
}
