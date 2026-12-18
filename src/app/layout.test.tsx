import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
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
    expect(md.icons).toEqual({
      icon: [
        { url: "/icons/favicon-test.ico", sizes: "any" },
        { url: "/icons/icon-test.svg", type: "image/svg+xml" },
      ],
      apple: "/icons/apple-touch-icon-test.png",
    });
    expect(layout.viewport.themeColor).toBe("#fab219");
  });

  it("fuera de TEST: sin `icons` propios (siguen los de src/app) y theme-color por esquema", async () => {
    const layout = await loadLayout(undefined);
    const md = await layout.generateMetadata();
    expect(md.icons).toBeUndefined();
    expect(layout.viewport.themeColor).toHaveLength(2);
  });

  it("en TEST: splash de iOS con la cinta (una por dispositivo, sin variante dark/light), todos los archivos existen y miden lo de su media query", async () => {
    const layout = await loadLayout("dev");
    const md = await layout.generateMetadata();
    const images = (md.appleWebApp as { startupImage: { url: string; media: string }[] }).startupImage;
    expect(images).toHaveLength(16);
    for (const { url, media } of images) {
      expect(url).toMatch(/^\/splash\/test\/[a-z0-9-]+\.png$/);
      expect(media).not.toContain("prefers-color-scheme");
      const file = path.join(process.cwd(), "public", url);
      expect(existsSync(file), url).toBe(true);
      const png = readFileSync(file);
      const [w, h, r] = [/device-width: (\d+)px/, /device-height: (\d+)px/, /pixel-ratio: (\d+)/].map((re) => Number(re.exec(media)![1]));
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], url).toEqual([w! * r!, h! * r!]);
    }
  });

  it("en TEST: el favicon .ico existe y es un ICO con PNGs", async () => {
    const file = path.join(process.cwd(), "public/icons/favicon-test.ico");
    expect(existsSync(file)).toBe(true);
    const ico = readFileSync(file);
    expect([ico.readUInt16LE(0), ico.readUInt16LE(2)]).toEqual([0, 1]);
    expect(ico.readUInt16LE(4)).toBeGreaterThanOrEqual(2);
  });

  it("fuera de TEST: splash de producción intactos (dark + light por dispositivo)", async () => {
    const layout = await loadLayout(undefined);
    const md = await layout.generateMetadata();
    const images = (md.appleWebApp as { startupImage: { url: string; media: string }[] }).startupImage;
    expect(images).toHaveLength(32);
    expect(images.every((i) => /^\/splash\/[a-z0-9-]+-(dark|light)\.png$/.test(i.url))).toBe(true);
    expect(images.every((i) => i.media.includes("prefers-color-scheme"))).toBe(true);
  });
});

describe("favicon de marca fuera de la convención de archivos de app/", () => {
  // `src/app/favicon.ico` se inyecta como primer <link rel="icon"> en TODOS los entornos, delante del favicon de
  // TEST: Chrome mostraría el violeta en la app de test. Vive en `public/` (lo piden los navegadores en /favicon.ico).
  it("no hay src/app/favicon.ico y el de marca está en public/", () => {
    expect(existsSync(path.join(process.cwd(), "src/app/favicon.ico"))).toBe(false);
    expect(existsSync(path.join(process.cwd(), "public/favicon.ico"))).toBe(true);
  });
});
