"use client";

import { LazyMotion } from "motion/react";

// `strict`: un `motion.*` olvidado (en vez de `m.*`) lanza error en dev en lugar de
// arrastrar el bundle completo en silencio.
const loadFeatures = () => import("./motion-features").then((mod) => mod.default);
const loadFeaturesMax = () => import("./motion-features-max").then((mod) => mod.default);

/** Se monta una sola vez en `Providers`: todo `m.*` de la app usa `domAnimation`. */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  return (
    <LazyMotion features={loadFeatures} strict>
      {children}
    </LazyMotion>
  );
}

/**
 * Anidado solo donde hace falta `drag`/`layout` (hoy: carrusel de onboarding).
 * Pisa las features del `MotionProvider` para su subárbol.
 */
export function MotionMaxProvider({ children }: { children: React.ReactNode }) {
  return (
    <LazyMotion features={loadFeaturesMax} strict>
      {children}
    </LazyMotion>
  );
}
