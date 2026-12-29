"use client";

import { useEffect, useId, useRef, useState, type CSSProperties, type ReactElement } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Icon, type IconName } from "../core/Icon";
import { Logo } from "../core/Logo";
import type { TabItem } from "./TabBar";
import { useScrollOverflow } from "@/hooks/use-scroll-overflow";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

export interface SidebarNavItem {
  id: string;
  route: string;
  icon: IconName;
  label: string;
}

export interface SidebarNavGroup {
  id: string;
  caption?: string | undefined;
  /**
   * PERF-08: `false` apaga el prefetch RSC de los links del grupo. Default
   * `true` (comportamiento histórico). Los grupos secundarios (listas largas
   * de destinos que se visitan de a uno) lo apagan: con todo prefetcheado
   * salían ~16 requests RSC al cargar una pantalla en escritorio.
   */
  prefetch?: boolean | undefined;
  items: SidebarNavItem[];
}

export interface SidebarProps {
  tabs: TabItem[];
  /**
   * Navegación agrupada de escritorio (ver `buildDesktopNav` en
   * `src/lib/nav/desktop-nav.ts`). Cuando está presente reemplaza el
   * render por `tabs` — que solo trae los 4 slots del móvil — para
   * aprovechar el alto disponible. `onNavigate` recibe la `route`, no el
   * `id` (a diferencia de `onChange`, pensado para los tabs de `TabItem`).
   */
  groups?: SidebarNavGroup[] | undefined;
  onNavigate?: ((route: string) => void) | undefined;
  active?: string | undefined;
  onChange?: ((id: string) => void) | undefined;
  onAdd?: (() => void) | undefined;
  /** Último ítem del panel, después de "Más" — mismo flujo de confirmación que `/more`. */
  onSignOut?: (() => void) | undefined;
  signOutLabel?: string | undefined;
  /**
   * #135 — riel de íconos (1024-1279): 72px en el flujo para que entre el split
   * lista+detalle. Expandir superpone el panel completo sin empujar el contenido.
   */
  rail?: boolean | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
}

const navButtonStyle: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 12,
  height: 44,
  padding: "0 12px",
  borderRadius: "var(--radius-chip)",
  border: 0,
  cursor: "pointer",
  textAlign: "left",
  width: "100%",
  // `minWidth: 0`: un hijo flex vale `min-width: auto` por default, que
  // ignora `text-overflow` en el `<span>` de abajo y lo empuja a wrappear
  // en dos líneas en vez de truncar — pasaba con labels largos ("Estado de
  // sincronización", "Reglas de autocategorización") en los `--sidebar-width`
  // angostos (248px).
  minWidth: 0,
  textDecoration: "none",
};

/** #135 — caja del riel: 44x44 centrada, solo ícono. */
const compactStyle: CSSProperties = { justifyContent: "center", width: 44, height: 44, padding: 0, flexShrink: 0, alignSelf: "center" };

function NavButtonContent({ icon, label, on, compact }: { icon: IconName; label: string; on: boolean; compact: boolean }) {
  return (
    <>
      <Icon name={icon} size={20} strokeWidth={on ? 1.9 : 1.5} color={on ? "var(--primary-ink)" : "var(--text-secondary)"} style={{ flexShrink: 0 }} />
      <span
        className={compact ? "sr-only" : undefined}
        style={
          compact
            ? undefined
            : {
                fontFamily: "var(--font-sans)",
                fontSize: 15,
                fontWeight: 500,
                color: on ? "var(--text-primary)" : "var(--text-secondary)",
                minWidth: 0,
                overflow: "hidden",
                whiteSpace: "nowrap",
                textOverflow: "ellipsis",
              }
        }
      >
        {label}
      </span>
    </>
  );
}

/**
 * #135 — tooltip de los controles del riel (hover y foco de teclado). El árbol
 * no cambia al expandir (solo se deshabilita): así el control conserva el foco.
 */
function RailTip({ label, enabled, children }: { label: string; enabled: boolean; children: ReactElement }) {
  return (
    <Tooltip disabled={!enabled}>
      <TooltipTrigger render={children} />
      {enabled ? (
        <TooltipContent side="right" sideOffset={8} className="motion-reduce:animate-none">
          {label}
        </TooltipContent>
      ) : null}
    </Tooltip>
  );
}

/**
 * Fase 1 del plan de fluidez de navegación: con `href` renderiza
 * `<Link prefetch>` (el sidebar entero está siempre en viewport, así que
 * toda la navegación de escritorio queda prefetcheada apenas hidrata) — sin
 * `href` mantiene el `<button onClick>` de siempre.
 */
function NavButton({
  icon,
  label,
  on,
  href,
  onClick,
  prefetch = true,
  rail,
  compact,
}: {
  icon: IconName;
  label: string;
  on: boolean;
  href?: string | undefined;
  onClick: () => void;
  prefetch?: boolean | undefined;
  rail: boolean;
  compact: boolean;
}) {
  const style: CSSProperties = { ...navButtonStyle, background: on ? "var(--surface-2)" : "transparent", ...(compact ? compactStyle : null) };
  const content = <NavButtonContent icon={icon} label={label} on={on} compact={compact} />;
  const element = href ? (
    // En el riel `onClick` cierra el panel expandido; sin riel el link navega solo, como siempre.
    <Link href={href} prefetch={prefetch} aria-current={on ? "page" : undefined} {...(rail ? { onClick } : {})} style={style}>
      {content}
    </Link>
  ) : (
    <button type="button" onClick={onClick} aria-current={on ? "page" : undefined} style={style}>
      {content}
    </button>
  );
  return rail ? (
    <RailTip label={label} enabled={compact}>
      {element}
    </RailTip>
  ) : (
    element
  );
}

/**
 * Navegación de escritorio — a partir de 1024px (`lg`) reemplaza la
 * `TabBar` inferior, que queda oculta (ver `(app)/app-shell.tsx`). El FAB deja
 * de tener sentido como elemento flotante en un layout de escritorio: acá
 * es un botón normal, primero en la lista. La visibilidad (`hidden lg:flex`)
 * la decide quien lo usa vía `className` — este componente no fija `display`.
 *
 * Cabecera fija (logo + botón agregar) más `<nav>` con scroll propio e
 * independiente del contenido — el `<aside>` no scrollea, así que nunca se
 * va con la página.
 */
export function Sidebar({ tabs, groups, onNavigate, active, onChange, onAdd, onSignOut, signOutLabel, rail = false, className, style }: SidebarProps) {
  const t = useTranslations();
  const navTabs = tabs.filter((tab) => !tab.fab);
  const { ref: navRef, overflowing } = useScrollOverflow<HTMLElement>();

  // #135 — estado local y sin persistir. Si el riel desaparece (≥1280) se olvida.
  const [open, setOpen] = useState(false);
  if (open && !rail) setOpen(false);
  const expanded = rail && open;
  const compact = rail && !open;
  const panelId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);

  useEffect(() => {
    if (!expanded) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      setOpen(false);
      toggleRef.current?.focus();
    }
    function onPointerDown(e: PointerEvent) {
      if (!panelRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [expanded]);

  const logo = (
    /* `Link`, no un `div` suelto: es lo primero que alguien toca cuando
       busca "volver al principio" — el gesto más natural que existe
       para un wordmark en un header. Mismo `Link prefetch` que `NavButton`. */
    <Link href="/" prefetch {...(rail ? { onClick: close } : {})} style={{ padding: "0 8px", display: "block", width: "fit-content" }}>
      <Logo />
    </Link>
  );

  const addButton = (
    <button
      type="button"
      aria-label={compact ? t("ds.tabBar.add") : undefined}
      onClick={() => {
        close();
        onAdd?.();
      }}
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        height: 44,
        borderRadius: "var(--radius-button)",
        border: 0,
        background: "var(--primary-fill)",
        color: "var(--primary-on-fill)",
        fontFamily: "var(--font-sans)",
        fontSize: 15,
        fontWeight: 600,
        cursor: "pointer",
        ...(compact ? compactStyle : null),
      }}
    >
      <Icon name="plus" size={18} strokeWidth={2} />
      {compact ? null : t("ds.tabBar.add")}
    </button>
  );

  const signOutButton = (
    <button
      type="button"
      onClick={() => {
        close();
        onSignOut?.();
      }}
      style={{ ...navButtonStyle, background: "transparent", ...(compact ? compactStyle : null) }}
    >
      <Icon name="sign-out" size={20} strokeWidth={1.5} color="var(--text-secondary)" />
      <span className={compact ? "sr-only" : undefined} style={compact ? undefined : { fontFamily: "var(--font-sans)", fontSize: 15, fontWeight: 500, color: "var(--text-secondary)" }}>
        {signOutLabel}
      </span>
    </button>
  );

  const toggleLabel = expanded ? t("ds.sidebar.collapse") : t("ds.sidebar.expand");

  // `scroll-fade-bottom`: mismo fade que `/accounts` (`globals.css`) sobre
  // el borde inferior del `<nav>` que scrollea. Tiene que ir en un contenedor
  // no-scrolleable (el `<aside>`, o el panel del riel) y no en `<nav>` — el
  // pseudo-elemento se ancla al `bottom:0` de ahí, y por eso el padding-bottom
  // vive adentro de `<nav>` (ver más abajo): si quedara afuera, el fade gastaría
  // la mayor parte de sus 32px sobre el padding sólido en vez de sobre el
  // contenido real — el corte abrupto que se reportó.
  const panelStyle: CSSProperties = {
    flexDirection: "column",
    minHeight: 0,
    // Fondo opaco propio: sin esto, con el fondo de puntos (opt-in) encendido
    // en el `.app-shell` que lo contiene, la retícula se filtraría por acá —
    // el único hermano del shell sin `background: var(--page)` ya puesto.
    background: "var(--page)",
    borderRight: "1px solid var(--border)",
    padding: "24px 0 0",
  };

  const body = (
    <>
      <div style={{ flexShrink: 0, display: "flex", flexDirection: "column", gap: 24, padding: compact ? "0 0 20px" : rail ? "0 16px 20px" : "0 16px 24px", alignItems: compact ? "center" : undefined }}>
        {rail ? (
          <>
            <div style={{ display: "flex", alignItems: "center", justifyContent: compact ? "center" : "space-between" }}>
              {compact ? null : logo}
              <RailTip label={toggleLabel} enabled={compact}>
                <button
                  ref={toggleRef}
                  type="button"
                  aria-label={toggleLabel}
                  aria-expanded={expanded}
                  aria-controls={panelId}
                  onClick={() => setOpen((value) => !value)}
                  className="flex size-11 shrink-0 cursor-pointer items-center justify-center border-0 bg-transparent p-0 text-text-secondary"
                >
                  <Icon name="sidebar" size={20} />
                </button>
              </RailTip>
            </div>
            <RailTip label={t("ds.tabBar.add")} enabled={compact}>
              {addButton}
            </RailTip>
          </>
        ) : (
          <>
            {logo}
            {addButton}
          </>
        )}
      </div>

      <nav
        ref={navRef}
        aria-label={t("ds.sidebar.navLabel")}
        // `paddingBottom: 32` acá (no en `<aside>`): es el aire que evita que
        // el último ítem (o el botón de cerrar sesión) quede pegado contra
        // el borde real del scroller — el mismo que consume el fade de
        // `scroll-fade-bottom` de arriba.
        // #135 — en el riel: sin barra nativa (no entra en 72px) y 4px arriba
        // para que el scroller no recorte el anillo de foco del primer ítem.
        className={compact ? "no-scrollbar" : undefined}
        style={{ flex: 1, minHeight: 0, overflowY: "auto", overflowX: compact ? "hidden" : undefined, overscrollBehavior: "contain", display: "flex", flexDirection: "column", gap: 16, padding: compact ? "4px 0 24px" : rail ? "4px 16px 24px" : "0 16px 24px" }}
      >
        {groups ? (
          groups.map((group) => (
            <div key={group.id} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              {group.caption ? (
                <div
                  className={compact ? "sr-only" : undefined}
                  style={compact ? undefined : {
                    fontFamily: "var(--font-sans)",
                    fontSize: 11,
                    lineHeight: "16px",
                    fontWeight: 600,
                    letterSpacing: ".08em",
                    textTransform: "uppercase",
                    color: "var(--text-muted)",
                    padding: "0 12px 4px",
                  }}
                >
                  {group.caption}
                </div>
              ) : null}
              {group.items.map((item) => (
                <NavButton key={item.id} icon={item.icon} label={item.label} on={item.id === active} href={item.route}
                  prefetch={group.prefetch ?? true}
                  rail={rail}
                  compact={compact}
                  onClick={() => {
                    close();
                    // Con `href` el `<Link>` ya navega: en el riel `onClick` solo cierra.
                    if (!rail) onNavigate?.(item.route);
                  }}
                />
              ))}
            </div>
          ))
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            {navTabs.map((tab) => (
              <NavButton key={tab.id} icon={tab.icon} label={tab.label} on={tab.id === active} href={tab.href} rail={rail} compact={compact}
                onClick={() => {
                  close();
                  if (!rail || !tab.href) onChange?.(tab.id);
                }}
              />
            ))}
          </div>
        )}
        {onSignOut ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 2, marginTop: "auto", paddingTop: 8 }}>
            {rail ? (
              <RailTip label={signOutLabel ?? ""} enabled={compact}>
                {signOutButton}
              </RailTip>
            ) : (
              signOutButton
            )}
          </div>
        ) : null}
      </nav>
    </>
  );

  if (!rail) {
    return (
      <aside
        className={`scroll-fade-bottom ${className ?? ""}`.trim()}
        data-scroll-overflow={overflowing}
        style={{ ...panelStyle, position: "relative", width: "var(--sidebar-width)", flexShrink: 0, height: "100%", ...style }}
      >
        {body}
      </aside>
    );
  }

  return (
    <TooltipProvider>
      <aside className={className} style={{ position: "relative", width: "var(--sidebar-rail-width)", flexShrink: 0, flexDirection: "column", height: "100%", minHeight: 0, ...style }}>
        <div
          ref={panelRef}
          id={panelId}
          className="scroll-fade-bottom flex"
          data-scroll-overflow={overflowing}
          // Foco que sale del panel = se cierra. Sin `relatedTarget` (click en
          // zona muerta) lo resuelve el `pointerdown` de arriba.
          onBlur={(e) => {
            if (expanded && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) close();
          }}
          style={{
            ...panelStyle,
            position: "absolute",
            top: 0,
            bottom: 0,
            left: 0,
            width: expanded ? "var(--sidebar-width)" : "100%",
            // Encima del contenido del shell, debajo de `Modal` (150).
            zIndex: 40,
            boxShadow: expanded ? "var(--shadow-sheet)" : undefined,
          }}
        >
          {body}
        </div>
      </aside>
    </TooltipProvider>
  );
}
