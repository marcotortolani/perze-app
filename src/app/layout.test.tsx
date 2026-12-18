import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next-intl/server", () => ({
  getLocale: async () => "es",
  getTranslations: async () => (key: string) => key,
}));
vi.mock("geist/font/sans", () => ({ GeistSans: { variable: "" } }));
vi.mock("geist/font/mono", () => ({ GeistMono: { variable: "" } }));
vi.mock("./globals.css", () => ({}));
vi.mock("@/components/intl-boundary", () => ({ IntlBoundary: () => null }));
vi.mock("@/components/providers", () => ({ Providers: () => null }));
vi.mock("@/i18n/request", () => ({ LOCALE_COOKIE: "perze_locale" }));
vi.mock("@/components/test-mode-band", () => ({ TestModeBand: () => null }));

async function loadLayout(perzeEnv: string | undefined) {
  vi.resetModules();
  vi.doMock("@/env", () => ({ env: { NEXT_PUBLIC_PERZE_ENV: perzeEnv, NEXT_PUBLIC_SITE_URL: undefined } }));
  return import("./layout");
}

afterEach(() => vi.doUnmock("@/env"));

describe("layout metadata — modo TEST (#096)", () => {
  it("en TEST: apple-touch-icon PNG de la cinta, ícono SVG y theme-color amarillo", async () => {
    const layout = await loadLayout("dev");
    const md = await layout.generateMetadata();
    expect(md.icons).toEqual({ icon: "/icons/icon-test.svg", apple: "/icons/apple-touch-icon-test.png" });
    expect(layout.viewport.themeColor).toBe("#fab219");
  });

  it("fuera de TEST: sin `icons` propios (siguen los de src/app) y theme-color por esquema", async () => {
    const layout = await loadLayout(undefined);
    const md = await layout.generateMetadata();
    expect(md.icons).toBeUndefined();
    expect(layout.viewport.themeColor).toHaveLength(2);
  });
});
