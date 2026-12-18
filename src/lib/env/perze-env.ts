/**
 * #096 — modo TEST. `NEXT_PUBLIC_PERZE_ENV=dev` marca una app que apunta al
 * proyecto de Supabase de prueba: franja, título, ícono y manifest lo dicen
 * para que nunca se confunda con producción. Ausente o con cualquier otro
 * valor, la app se comporta exactamente como producción.
 */
export function isTestEnv(perzeEnv: string | undefined): boolean {
  return perzeEnv === "dev";
}

/**
 * Login con contraseña para entrar con los usuarios del seed de TEST
 * (`pnpm db:seed`). Decisión de Marco (2026-12-08): **solo en `next dev`
 * local contra TEST**. Las dos condiciones a la vez — un build de
 * producción o un preview tienen `NODE_ENV=production` y no lo ven nunca,
 * aunque lleven `NEXT_PUBLIC_PERZE_ENV=dev`. El resto de auth (OTP, OAuth)
 * no cambia: PERZE sigue sin contraseñas para cualquier usuario real.
 */
export function isDevPasswordLoginEnabled(nodeEnv: string | undefined, perzeEnv: string | undefined): boolean {
  return nodeEnv === "development" && isTestEnv(perzeEnv);
}

/** Ref del proyecto de Supabase (`<ref>.supabase.co`), para la hoja de la franja. */
export function supabaseRefFromUrl(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const host = new URL(url).hostname;
    const match = /^([a-z0-9]+)\.supabase\.co$/i.exec(host);
    return match?.[1] ?? host;
  } catch {
    return null;
  }
}

export const TEST_TITLE_PREFIX = "TEST · ";
/** `--env-dev` en hex: los metadatos (`theme-color`, manifest) no leen CSS. */
export const ENV_DEV_HEX = "#fab219";
/**
 * Íconos del modo TEST (cinta de peligro), generados con `scripts/generate-test-icons.mjs` a partir
 * de `public/icons/icon-test.svg`. Solo se usan con `isTestEnv`; producción conserva los suyos.
 */
export const TEST_ICON_SVG = "/icons/icon-test.svg";
export const TEST_APPLE_TOUCH_ICON = "/icons/apple-touch-icon-test.png";
/** Favicon del navegador en TEST (ICO 16/32/48 de la cinta) + el SVG para pestañas que lo prefieren. */
export const TEST_FAVICON_ICO = "/icons/favicon-test.ico";
/** Splash de iOS en TEST: `public/splash/test/<dispositivo>.png`, una sola variante (la cinta no cambia con dark/light). */
export const TEST_SPLASH_DIR = "/splash/test";
/** Íconos del shortcut de captura en TEST (96 propio; 192 reutiliza el ícono any). */
export const TEST_SHORTCUT_ICONS = [
  { src: "/icons/shortcut-test-96.png", sizes: "96x96", type: "image/png" },
  { src: "/icons/icon-test-192.png", sizes: "192x192", type: "image/png" },
] as const;
export const TEST_MANIFEST_ICONS = [
  { src: "/icons/icon-test-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
  { src: "/icons/icon-test-192-maskable.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
  { src: "/icons/icon-test-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
  { src: "/icons/icon-test-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  { src: TEST_ICON_SVG, sizes: "any", type: "image/svg+xml", purpose: "any" },
] as const;
