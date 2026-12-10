"use client";

import { useTranslations } from "next-intl";
import { usePathname, useRouter } from "next/navigation";
import { createContext, Fragment, useContext, useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/design-system/core/Icon";
import { IconButton } from "@/design-system/core/IconButton";
import { registerOverlay } from "@/design-system/core/Overlay";
import { useMotionIntensity } from "@/components/motion";
import { useIsDesktop } from "@/hooks/use-is-desktop";

/** Mismo `--duration-base` que `Overlay` (`src/design-system/core/Overlay.tsx`) — la otra primitiva de portal a `document.body` de la app, misma sensación de "hoja que entra". */
const TRANSITION_MS = 240;

/** Mismo `--duration-reduced` que usa el resto del sistema para "solo fundido". */
const REDUCED_TRANSITION_MS = 120;

const ModalCloseContext = createContext<(() => void) | null>(null);

/** `true` cuando el `Modal` se dibuja como ventana centrada (desktop ≥ 1024 px). Los flujos lo leen para no duplicar la X ni el `min-height: 100svh` de `ScreenShell`. */
const ModalWindowContext = createContext(false);
export function useModalWindow(): boolean {
  return useContext(ModalWindowContext);
}

/** De dónde viene el pedido de cierre: click en el scrim, Escape o la X / chevron del propio `Modal`. */
export type ModalDismissSource = "backdrop" | "esc" | "close";
/** `"block"` deja la ventana abierta (p. ej. borrador sucio). Sin `onDismiss`, siempre `"close"`. */
export type ModalDismissResult = "close" | "block";
export type ModalDismissHandler = (source: ModalDismissSource) => ModalDismissResult;

/**
 * Los flujos (`CaptureFlow`, `AccountFormFlow`) son dueños del estado que
 * decide si se puede cerrar, pero `onDismiss` se pasa en el `page.tsx` que
 * renderiza `<Modal>` — por encima de ellos. El page guarda el handler en un
 * ref y el flujo lo reemplaza; así no hace falta subir el store del borrador.
 */
export type ModalDismissRef = RefObject<ModalDismissHandler>;

/** Ventana de flujo (captura, nueva cuenta): alto fijo para que no salte entre pasos. */
const FIXED_HEIGHT = "min(800px, 90dvh)";
const AUTO_MAX_HEIGHT = "85dvh";
const FOCUSABLE = 'input, button, [href], [tabindex]:not([tabindex="-1"])';

/**
 * Controles a los que Tab realmente llega: el `first`/`last` del trap salen de
 * acá. Sin filtrar, un botón deshabilitado como último (el "Siguiente" de la
 * captura con el monto vacío) nunca recibe el foco y Tab se escapa de la
 * ventana hacia el fondo.
 */
function tabbableIn(panel: HTMLElement): HTMLElement[] {
  return Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => !el.matches(':disabled, [tabindex="-1"]') && el.closest("[hidden]") === null && el.getClientRects().length > 0
  );
}

/**
 * El `onClose`/`onCancel` que `CaptureFlow`/`AccountFormFlow` reciben desde
 * cada `page.tsx` interceptado llama a esto en vez de `router.back()`
 * directo — si no, la salida animada de `Modal` (ver más abajo) solo
 * corre para el backdrop y el botón `contained`, y guardar/cancelar desde
 * ADENTRO del flujo (que es el cierre más común) sigue desapareciendo de
 * golpe. Fallback a `router.back()` solo por si algún consumidor viejo
 * quedara fuera del árbol de `Modal` — no debería pasar nunca en uso normal.
 */
export function useModalClose(): () => void {
  const ctx = useContext(ModalCloseContext);
  const router = useRouter();
  return ctx ?? (() => router.back());
}

/**
 * Envoltorio de rutas interceptadas (`/add`, `/accounts/new`,
 * `/transactions/[id]` y `/accounts/[id]` en mobile) — URL propia, back
 * nativo. `router.back()` cierra volviendo a donde estaba, sin re-fetch de
 * la pantalla de abajo (a diferencia de `router.push('/')`).
 *
 * `background: var(--page)` es a propósito, aunque algunas pantallas
 * envueltas (las que usan `ScreenShell`) ya pintan la suya propia: sin
 * esto acá, una pantalla que vive normalmente DENTRO de `(app)/app-shell.tsx`
 * (como los detalles de movimiento/cuenta, sin `ScreenShell` porque asumen
 * el fondo del shell) queda transparente al interceptarse — en mobile,
 * `children` y `detail` se apilan en el mismo DOM (`transactions/layout.tsx`,
 * `accounts/page.tsx`), así que sin fondo sólido el texto de la lista de
 * atrás se ve encimado con el del modal. `overflowY: auto` porque el
 * contenido interceptado no siempre trae su propio scroll (`ScreenShell`
 * tampoco lo pone) y acá sí puede superar el alto del viewport.
 *
 * `createPortal(..., document.body)`: en mobile este componente se monta
 * como hijo del slot `detail` dentro de `.app-shell-main`/`.app-shell`
 * (`transactions/layout.tsx`, `accounts/page.tsx`) — cualquier ancestro
 * con `transform`, `filter` o `contain` (o que Tailwind/una librería le
 * agregue después) convierte este `position: fixed` en relativo a ESE
 * ancestro en vez de al viewport, y el overlay termina recortado o
 * apilado en el lugar equivocado en vez de cubrir la pantalla entera. El
 * portal lo saca de ese árbol. Sin guardia de montaje (a diferencia de un
 * portal que pudiera aparecer en el render inicial de servidor): `Modal`
 * solo se monta al interceptar una navegación blanda ya en el cliente
 * (`@modal/(.)add`, `@detail/(.)[id]`), nunca en el árbol que SSR envía —
 * mismo criterio que `Overlay` (`src/design-system/core/Overlay.tsx`),
 * que tampoco lo necesita.
 *
 * `contained`: esas mismas pantallas (sin `ScreenShell`) tampoco traen su
 * propio padding lateral ni el ancho máximo centrado que les da
 * `(app)/app-shell.tsx` normalmente — interceptadas sin esto quedaban
 * pegadas borde a borde, ocupando el 100% del viewport sin control. Las
 * que sí usan `ScreenShell` (`/add`, `/accounts/new`) ya se centran solas
 * y quedan con `contained` en false (default) para no duplicar el padding.
 *
 * `title` (solo con `contained`): título en ese mismo header.
 *
 * `contained` también dibuja su propio botón de volver: el `AppHeader`
 * único del shell (`(app)/app-shell.tsx`) queda tapado debajo de este overlay
 * (`z-index: 50`), así que las pantallas de detalle interceptadas —que
 * registran su `onBack` ahí vía `usePageHeader`, asumiendo que ese header
 * siempre está visible— quedaban sin ninguna forma de volver en mobile
 * salvo el gesto de swipe del sistema. Las pantallas con `ScreenShell`
 * (`contained` en false) no lo necesitan: traen su propio header.
 */
export function Modal({
  children,
  contained = false,
  title,
  height = "auto",
  onDismiss,
}: {
  children: ReactNode;
  contained?: boolean;
  title?: string | undefined;
  /** Solo desktop: `"fixed"` = `min(800px, 90dvh)`; `"auto"` crece con el contenido hasta 85dvh. */
  height?: "auto" | "fixed";
  /** Puede vetar el cierre (`"block"`). El cierre desde adentro del flujo (`useModalClose`, p. ej. al guardar) no pasa por acá. */
  onDismiss?: ModalDismissHandler | undefined;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const t = useTranslations();
  const intensity = useMotionIntensity();
  const isDesktop = useIsDesktop();
  // Desktop con intensidad "reducida": solo fundido, más corto (§ 5.4 del DS).
  const duration = intensity === "minimal" ? 0 : isDesktop && intensity === "reduced" ? REDUCED_TRANSITION_MS : TRANSITION_MS;
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);

  // Mismo problema que resolvía `Overlay` antes de su máquina de fases: sin
  // esto la pantalla interceptada aparecía de golpe (montaba ya en su
  // posición final) y `router.back()` la desmontaba en el mismo frame, sin
  // nada que animar. Acá no hay una prop `open` que gobernar (esto vive
  // detrás de una ruta interceptora, no de un booleano) — el estado de
  // "entrando"/"saliendo" lo lleva este componente solo, entre el montaje y
  // el momento en que algo pide cerrar.
  const [visible, setVisible] = useState(false);
  const [closing, setClosing] = useState(false);

  // El efecto de reset va atado a `pathname`, no a `[]` (solo-al-montar):
  // Next reutiliza a veces el mismo fiber de `Modal` entre una apertura de
  // esta ruta interceptada y la siguiente — cerrar y volver a tocar el "+"
  // no siempre desmonta y remonta de verdad (cache de segmentos/back
  // instantáneo del router). Con `[]`, la segunda apertura heredaba
  // `closing: true` de la vez anterior y el panel quedaba trabado con
  // `translateY(100%)` — visible en el DOM pero empujado fuera de la
  // pantalla, sin ninguna animación que lo trajera de vuelta. Atarlo a
  // `pathname` fuerza el reset cada vez que la URL vuelve a apuntar acá,
  // sea el mismo fiber o uno nuevo — `setVisible(false)` primero para que
  // incluso un fiber reusado (que ya estaba en `visible: true`) vuelva a
  // pasar por el estado de partida antes del frame que lo anima a `true`.
  useEffect(() => {
    // Sincronización genuina con `pathname`, no derivable del render: es
    // justo la reapertura de esta ruta (mismo fiber o no) la que hay que
    // resetear, y eso solo se sabe DESPUÉS de que `pathname` cambió —
    // mismo criterio que el reset de `dragY` al abrir en `Overlay.tsx`.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setClosing(false);
    setVisible(false);
    let entered = false;
    const raf = requestAnimationFrame(() => {
      entered = true;
      setVisible(true);
    });
    // Red de contención: si la pestaña queda oculta justo al abrir (la app
    // vuelve de background, se abre desde una notificación con la pantalla
    // recién encendida), el navegador suspende `requestAnimationFrame` del
    // todo hasta volver a primer plano — sin esto el panel quedaría
    // invisible indefinidamente en vez de solo tarde. `setTimeout` no se
    // suspende igual (como mucho se clampa a ~1s en pestañas ocultas), así
    // que sirve de red sin competir con el camino normal — `entered` evita
    // el trabajo doble cuando el rAF sí llegó a tiempo.
    const timeout = setTimeout(() => {
      if (!entered) setVisible(true);
    }, 50);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timeout);
    };
  }, [pathname]);

  // Con `cacheComponents`, Next no desmonta la ruta interceptada al cerrarla:
  // la oculta con `<Activity>` y al volver a abrirla muestra el MISMO árbol,
  // con todo su estado (borrador de la captura, fase del botón de guardar).
  // El cleanup de este efecto corre al ocultar; sumar `openId` ahí hace que
  // la próxima apertura monte los hijos de cero con un `key` nuevo, igual
  // que si la ruta se hubiera desmontado de verdad.
  const [openId, setOpenId] = useState(0);
  useEffect(() => () => setOpenId((id) => id + 1), []);

  // `router.back()` real se retrasa `duration` — tiempo para que el panel
  // termine de deslizarse afuera antes de que Next desmonte el slot
  // interceptado. El gesto de swipe-back del sistema (o el botón físico de
  // Android) no pasa por acá y cierra sin animar: es el mismo límite que
  // documenta `Overlay` para cualquier cierre que no dispare el propio JS.
  function close() {
    if (closing) return;
    if (duration === 0) {
      router.back();
      return;
    }
    setClosing(true);
    setTimeout(() => router.back(), duration);
  }

  function requestDismiss(source: ModalDismissSource) {
    if (onDismiss?.(source) === "block") return;
    close();
  }

  // Esc y trap de foco de la ventana de desktop. El handler de teclado lee
  // `requestDismiss` por ref: se re-crea en cada render y el efecto no debe
  // re-ejecutarse (volvería a robar el foco) — mismo motivo que `onCloseRef`
  // en `Overlay`.
  const dismissRef = useRef(requestDismiss);
  useEffect(() => {
    dismissRef.current = requestDismiss;
  });
  useEffect(() => {
    if (!isDesktop) return;
    const panel = panelRef.current;
    if (!panel) return;
    const previouslyFocused = document.activeElement;
    // El foco va a la ventana, no a un input ni a la X: Enter no debe cerrar
    // sin querer y el teclado físico del keypad tiene que funcionar de entrada.
    panel.focus();
    const originalOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    const layer = registerOverlay(panel);

    function onKeyDown(e: KeyboardEvent) {
      if (!layer.isTop() || !panel) return;
      if (e.key === "Escape") {
        e.stopPropagation();
        dismissRef.current("esc");
        return;
      }
      if (e.key !== "Tab") return;
      const items = tabbableIn(panel);
      if (items.length === 0) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === panel)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      layer.unregister();
      document.documentElement.style.overflow = originalOverflow;
      if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus();
    };
  }, [isDesktop]);

  const shown = visible && !closing;
  const content = (
    <ModalCloseContext.Provider value={close}>
      <Fragment key={openId}>{children}</Fragment>
    </ModalCloseContext.Provider>
  );

  if (isDesktop) {
    const scale = intensity === "full";
    const transition =
      intensity === "minimal"
        ? "none"
        : scale
          ? `transform ${duration}ms var(--ease-spring-snappy), opacity ${duration}ms var(--ease-spring-snappy)`
          : `opacity ${duration}ms var(--ease-spring-snappy)`;
    const windowEl = (
      <div
        role="presentation"
        onClick={(e) => {
          if (e.target === e.currentTarget) requestDismiss("backdrop");
        }}
        style={{
          position: "fixed",
          inset: 0,
          // Encima del chrome del shell, debajo de `Overlay` (200): un Sheet abierto desde adentro queda arriba.
          zIndex: 150,
          background: "var(--scrim)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          opacity: shown ? 1 : 0,
          transition: intensity === "minimal" ? "none" : `opacity ${duration}ms var(--ease-spring-snappy)`,
        }}
      >
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={title ? titleId : undefined}
          aria-label={title ? undefined : t("ds.modal.dialog")}
          tabIndex={-1}
          style={{
            width: "min(var(--content-max-width), calc(100vw - 48px))",
            height: height === "fixed" ? FIXED_HEIGHT : undefined,
            maxHeight: height === "fixed" ? FIXED_HEIGHT : AUTO_MAX_HEIGHT,
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            outline: "none",
            background: "var(--page)",
            borderRadius: "var(--radius-sheet)",
            boxShadow: "var(--shadow-sheet)",
            opacity: shown ? 1 : 0,
            transform: scale ? (shown ? "scale(1)" : "scale(0.96)") : "none",
            transition,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: "var(--header-height)", flexShrink: 0, paddingLeft: 20, paddingRight: 6 }}>
            <span id={titleId} className="t-body min-w-0 truncate font-semibold text-text-primary">
              {title}
            </span>
            <IconButton icon="close" ariaLabel={t("ds.modal.close")} onClick={() => requestDismiss("close")} />
          </div>
          <div
            style={{
              flex: "1 1 auto",
              minHeight: 0,
              overflowY: "auto",
              overscrollBehavior: "contain",
              display: "flex",
              flexDirection: "column",
              paddingInline: contained ? "var(--screen-padding)" : 0,
              paddingBottom: contained ? 20 : 0,
            }}
          >
            <ModalWindowContext.Provider value>{content}</ModalWindowContext.Provider>
          </div>
        </div>
      </div>
    );
    return createPortal(windowEl, document.body);
  }

  const transform = `translateY(${shown ? "0" : "100%"})`;
  const transition = `transform ${duration}ms var(--ease-spring-snappy)`;

  const overlay = (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 50,
        display: "flex",
        flexDirection: "column",
        background: "var(--page)",
        overflowY: "auto",
        overscrollBehavior: "contain",
        transform,
        transition,
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) requestDismiss("backdrop");
      }}
    >
      {contained ? (
        <>
          <div style={{ display: "flex", alignItems: "center", height: "var(--header-height)", paddingTop: "var(--safe-top)", paddingInline: "var(--screen-padding)", flexShrink: 0 }}>
            <button
              type="button"
              onClick={() => requestDismiss("close")}
              aria-label={t("ds.appHeader.back")}
              style={{ width: 44, height: 44, marginLeft: -12, display: "flex", alignItems: "center", justifyContent: "center", background: "none", border: 0, cursor: "pointer" }}
            >
              <Icon name="chevron-left" size={22} color="var(--text-secondary)" />
            </button>
            {/* Título opcional: el `AppHeader` del shell queda tapado por este overlay, así que el detalle que lo necesita lo pasa acá. */}
            {title ? <span className="t-body ml-1 min-w-0 truncate font-semibold text-text-primary">{title}</span> : null}
          </div>
          <div style={{ width: "100%", maxWidth: "var(--content-max-width)", margin: "0 auto", paddingInline: "var(--screen-padding)", paddingBottom: "var(--safe-bottom)" }}>
            {content}
          </div>
        </>
      ) : (
        content
      )}
    </div>
  );

  return createPortal(overlay, document.body);
}
