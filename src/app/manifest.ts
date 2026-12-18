import type { MetadataRoute } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { env } from "@/env";
import { ENV_DEV_HEX, isTestEnv, TEST_MANIFEST_ICONS, TEST_SHORTCUT_ICONS } from "@/lib/env/perze-env";

/** #096 — en TEST la PWA instalada se distingue de la de producción: nombre, color e ícono. */
const TEST_ENV = isTestEnv(env.NEXT_PUBLIC_PERZE_ENV);
const TEST_ICONS: MetadataRoute.Manifest["icons"] = [...TEST_MANIFEST_ICONS];

/**
 * Reemplaza `public/manifest.webmanifest` (borrado) para traducir
 * `description`, el shortcut de captura y `lang` según el locale de la
 * cookie `perze_locale` (ver `src/i18n/request.ts`). El resto del manifest
 * (íconos, colores, `start_url`) no depende del idioma.
 */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const [locale, t] = await Promise.all([getLocale(), getTranslations()]);

  return {
    id: "/",
    name: TEST_ENV ? "PERZE TEST" : "PERZE",
    short_name: TEST_ENV ? "PERZE TEST" : "PERZE",
    description: t("app.description"),
    start_url: "/",
    scope: "/",
    display: "standalone",
    // El splash de Android pinta este color detrás del ícono: en TEST, el amarillo de la cinta.
    background_color: TEST_ENV ? ENV_DEV_HEX : "#0a0a0b",
    theme_color: TEST_ENV ? ENV_DEV_HEX : "#0a0a0b",
    icons: TEST_ENV ? TEST_ICONS : [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-192-maskable.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icons/icon-mono-512.png", sizes: "512x512", type: "image/png", purpose: "monochrome" },
    ],
    shortcuts: [
      {
        name: t("app.shortcutAddExpense"),
        short_name: t("app.shortcutAddExpenseShort"),
        url: "/add",
        description: t("app.shortcutAddExpenseDescription"),
        icons: TEST_ENV
          ? [...TEST_SHORTCUT_ICONS]
          : [
              { src: "/icons/shortcut-gasto-96.png", sizes: "96x96", type: "image/png" },
              { src: "/icons/shortcut-gasto-192.png", sizes: "192x192", type: "image/png" },
            ],
      },
    ],
    categories: ["finance", "productivity"],
    lang: locale,
    dir: "ltr",
    share_target: {
      action: "/add",
      method: "GET",
      // #061: Chrome avisa si falta `enctype`. Con GET los params viajan en la query (sin archivos), así que
      // urlencoded es el valor que corresponde y no cambia el comportamiento.
      enctype: "application/x-www-form-urlencoded",
      params: { title: "title", text: "note", url: "url" },
    },
  };
}
