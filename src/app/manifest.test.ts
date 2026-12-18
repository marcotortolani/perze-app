import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next-intl/server", () => ({
  getLocale: async () => "es",
  getTranslations: async () => (key: string) => key,
}));

async function loadManifest(perzeEnv: string | undefined) {
  vi.resetModules();
  vi.doMock("@/env", () => ({ env: { NEXT_PUBLIC_PERZE_ENV: perzeEnv } }));
  const mod = await import("./manifest");
  return mod.default();
}

afterEach(() => vi.doUnmock("@/env"));

describe("manifest — modo TEST (#096, cinta de peligro)", () => {
  it("en TEST: nombre, colores amarillos e íconos PNG any + maskable (192/512) además del SVG", async () => {
    const m = await loadManifest("dev");
    expect(m.name).toBe("PERZE TEST");
    expect(m.theme_color).toBe("#fab219");
    expect(m.background_color).toBe("#fab219");
    const icons = m.icons ?? [];
    for (const size of ["192x192", "512x512"]) {
      for (const purpose of ["any", "maskable"]) {
        expect(icons).toContainEqual(
          expect.objectContaining({ sizes: size, type: "image/png", purpose, src: expect.stringContaining("icon-test-") }),
        );
      }
    }
    expect(icons.every((i) => i.src.includes("icon-test"))).toBe(true);
    expect(icons.some((i) => i.type === "image/svg+xml")).toBe(true);
  });

  it("fuera de TEST: manifest de producción intacto (sin íconos de test)", async () => {
    for (const value of [undefined, "prod"]) {
      const m = await loadManifest(value);
      expect(m.name).toBe("PERZE");
      expect(m.theme_color).toBe("#0a0a0b");
      expect(m.background_color).toBe("#0a0a0b");
      expect((m.icons ?? []).map((i) => i.src)).toEqual([
        "/icons/icon-192.png",
        "/icons/icon-192-maskable.png",
        "/icons/icon-512.png",
        "/icons/icon-512-maskable.png",
        "/icons/icon-mono-512.png",
      ]);
    }
  });

  it("en TEST: el shortcut de captura usa íconos de la cinta; fuera de TEST conserva los de marca", async () => {
    const test = await loadManifest("dev");
    expect(test.shortcuts?.[0]?.icons?.map((i) => i.src)).toEqual(["/icons/shortcut-test-96.png", "/icons/icon-test-192.png"]);
    const prod = await loadManifest(undefined);
    expect(prod.shortcuts?.[0]?.icons?.map((i) => i.src)).toEqual(["/icons/shortcut-gasto-96.png", "/icons/shortcut-gasto-192.png"]);
  });
});
