"use client";

import type { CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Banner, EmptyState, ErrorState, usePageHeader } from "@/design-system";
import { AnimatedBanner, PageEnter } from "@/components/motion";
import { HomeSkeleton } from "@/components/home-skeleton";
import { BirthdayBanner } from "@/components/birthday-banner";
import { ReminderBanner } from "@/components/reminder-banner";
import { BudgetClosureBanner } from "@/components/budget-closure-banner";
import { useCategoryLabel } from "@/hooks/use-category-label";
import { budgetClosureKey } from "@/stores/budget-closure-banner-store";
import { HomeDataProvider, useHomeDataState } from "@/features/home/home-data";
import { HomeBlocksLayout } from "@/features/home/HomeBlocksLayout";
import { ReviewEntry } from "@/features/movements/ReviewEntry";

/** Home real — Bloque B, Fase 6: hero de patrimonio, cuentas, estado del mes, insight, últimos movimientos. */
export default function HomePage() {
  const router = useRouter();
  const t = useTranslations();
  const state = useHomeDataState();
  const categoryLabel = useCategoryLabel();
  // `HomeBlocksLayout` (montado solo en el estado "ready") registra su
  // propio header con el botón "Personalizar" — como es un HIJO de este
  // componente, su efecto corre ANTES que el de acá (React dispara
  // layout effects de adentro hacia afuera), así que sin `enabled` este
  // `usePageHeader` de más abajo SIEMPRE pisaría el suyo en el mismo
  // commit y el botón nunca se vería. Acá solo registra mientras
  // `HomeBlocksLayout` no existe (loading/error/empty).
  usePageHeader({ title: t("nav.home") }, { enabled: state.status !== "ready" });

  if (state.status === "loading") return <HomeSkeleton />;
  if (state.status === "error") return <ErrorState {...state.error} />;
  if (state.status === "empty") return <EmptyState message={state.message} actionLabel={state.actionLabel} onAction={state.onAction} />;

  const { data } = state;
  const {
    scrollerRef,
    overflowing,
    showBirthdayBanner,
    birthdayAge,
    dismissBirthdayBanner,
    now,
    pending,
    conflictCount,
    stuckCount,
    showReminderBanner,
    activeReminder,
    showRecurringDueBanner,
    dueManualRecurringCount,
    dueManualRecurringRuleId,
    showBudgetClosureBanner,
    closureCandidate,
    dismissClosureBanner,
    categoryById,
  } = data;
  const closureCategory = closureCandidate?.budget.categoryId ? categoryById.get(closureCandidate.budget.categoryId) : undefined;
  const closureBudgetName = closureCandidate ? (closureCategory ? categoryLabel(closureCategory) : closureCandidate.budget.name) : "";

  return (
    // `PageEnter`: entrada suave del dashboard. Envuelve el retorno CON
    // DATOS, no los estados de carga de más arriba — así el gesto ocurre
    // cuando el contenido reemplaza al skeleton, en vez de animar el skeleton
    // y volver a animar cuando llegan los datos.
    <PageEnter>
    {/* `scroll-fade-bottom`: mismo tratamiento que `/accounts` — home maneja
        su propio scroll (sumada a `OWN_SCROLLER_ROUTES` en `(app)/app-shell.tsx`)
        para tener el mismo fade y aire real al final de "Movimientos recientes". */}
    <div className="scroll-fade-bottom" data-scroll-overflow={overflowing} style={{ "--scroll-fade-inset-right": "8px", height: "100%", minHeight: 0 } as CSSProperties}>
      <div
        ref={scrollerRef}
        className="pb-[calc(var(--chrome-bottom)_+_var(--block-gap)_+_18px)] lg:pb-8 scroll-gutter-right"
        style={{ height: "100%", minHeight: 0, overflowY: "auto", overflowX: "hidden", overscrollBehavior: "contain", paddingTop: "calc(var(--chrome-top) + 8px)" }}
      >
      {/* `AnimatedBanner`: los 5 banners de acá abajo aparecían con su
          propia animación de montaje pero desaparecían de golpe (mismo
          patrón que `Overlay`/`Modal` tenían antes de arreglarse), con un
          salto de layout en todo lo de abajo. Ver el comentario del
          componente para el detalle. */}
      <AnimatedBanner show={showBirthdayBanner}>
        <BirthdayBanner age={birthdayAge} onDismiss={() => dismissBirthdayBanner(now.getFullYear())} />
      </AnimatedBanner>
      {/* `margin` asimétrico, no `0 calc(-1 * var(--screen-padding))` en
          los dos lados: este banner vive DENTRO del scroller
          `scroll-gutter-right` de más arriba, que estira su propia caja
          12px a la derecha y le agrega 20px de padding — el contenido
          normal (la lista de cuentas, etc.) termina con un inset de 20px
          a la izquierda pero 28px a la derecha (20 + 8 de aire real de la
          barra de scroll, ver el comentario de `scroll-gutter-right` en
          globals.css). Un `margin: 0 -20px` simétrico solo cancelaba el
          lado izquierdo — el derecho quedaba 8px corto y el banner se
          veía sangrado torcido. */}
      <AnimatedBanner show={!!pending && pending > 0}>
        <Banner status="offline" pending={pending} style={{ marginLeft: "calc(-1 * var(--screen-padding))", marginRight: "calc(-1 * var(--screen-padding) - 8px)", borderRadius: 0 }} />
      </AnimatedBanner>
      {/* #061: un solo banner con el total. Sin entradas atascadas, el copy de siempre (conflictos de movimientos). */}
      <AnimatedBanner show={conflictCount + stuckCount > 0}>
        <Banner
          status="error"
          message={stuckCount > 0 ? t("conflictsPage.homeBannerStuck", { count: conflictCount + stuckCount }) : t("conflictsPage.homeBanner", { count: conflictCount })}
          action={{ label: t("conflictsPage.homeBannerAction"), onClick: () => router.push("/more/sync") }}
          // paddingRight +8px: el margen derecho de más arriba sangra 8px de más y la acción "Revisar" quedaba cortada (también en el banner de conflictos original).
          style={{ marginLeft: "calc(-1 * var(--screen-padding))", marginRight: "calc(-1 * var(--screen-padding) - 8px)", paddingRight: "calc(var(--screen-padding) + 8px)", borderRadius: 0 }}
        />
      </AnimatedBanner>
      {/* Recurrentes manuales (auto_post=false) vencidos o que vencen hoy —
          mismo criterio de prioridad que los banners de arriba. Un tap va
          directo al detalle si hay una sola regla pendiente, o al listado
          de `/recurring` (agrupado en "Manuales") si hay más de una. */}
      <AnimatedBanner show={showRecurringDueBanner}>
        <Banner
          status="warning"
          message={t("recurringPage.dueHomeBanner", { count: dueManualRecurringCount })}
          action={{
            label: t("recurringPage.dueHomeBannerAction"),
            onClick: () => router.push(dueManualRecurringRuleId ? `/recurring/${dueManualRecurringRuleId}` : "/recurring"),
          }}
          style={{ marginLeft: "calc(-1 * var(--screen-padding))", marginRight: "calc(-1 * var(--screen-padding) - 8px)", borderRadius: 0 }}
        />
      </AnimatedBanner>
      {/* El recordatorio informativo solo aparece si no hay ya otro banner
          arriba — offline/conflicto/cumpleaños/recurrentes vencidos son más
          urgentes, y apilar avisos es exactamente el ruido que este banner
          intenta evitar. */}
      <AnimatedBanner show={showReminderBanner}>
        <ReminderBanner reminder={activeReminder} />
      </AnimatedBanner>
      {/* Cierre de período de presupuesto — la prioridad MÁS BAJA de toda
          la cadena: nunca compite con el recordatorio informativo de
          arriba (los dos son "aviso de baja urgencia", así que solo uno
          se muestra a la vez — ver el criterio exacto en `home-data.tsx`,
          `showBudgetClosureBanner`). Entre presupuestos candidatos, el que
          se muestra es el de mayor desvío del límite (`budget-closure.ts`). */}
      {closureCandidate ? (
        <AnimatedBanner show={showBudgetClosureBanner}>
          <BudgetClosureBanner
            budgetId={closureCandidate.budget.id}
            budgetName={closureBudgetName}
            currencyCode={closureCandidate.budget.currencyCode}
            closure={closureCandidate.closure}
            onDismiss={() => dismissClosureBanner(budgetClosureKey(closureCandidate.budget.id, closureCandidate.closure.periodEnd))}
          />
        </AnimatedBanner>
      ) : null}

      {/* #087 — "N por revisar": borradores que entraron solos (atajo, OCR, MCP); nada si no hay. */}
      <ReviewEntry style={{ paddingBottom: 12 }} />

      <HomeDataProvider data={data}>
        <HomeBlocksLayout />
      </HomeDataProvider>
      </div>
    </div>
    </PageEnter>
  );
}
