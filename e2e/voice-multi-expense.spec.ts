import { test, expect } from "@playwright/test";
import { seedDemoHousehold } from "./helpers";

/** #085 — una frase con dos gastos abre la lista de borradores y se guardan juntos. */
test("voz multi-gasto: dos borradores con Brou Débito y 'Guardar 2'", async ({ page }, testInfo) => {
  // Evidencia de la tarjeta: capturas mobile (375×812) y desktop (1440×900).

  await page.addInitScript(() => {
    const transcript = "café 3.500 y nafta 20 mil con Brou";
    class FakeSpeechRecognition {
      continuous = false;
      interimResults = false;
      lang = "";
      onresult: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onstart: (() => void) | null = null;
      start() {
        setTimeout(() => {
          this.onstart?.();
          this.onresult?.({ results: [{ isFinal: true, 0: { transcript } }] });
          this.onend?.();
        }, 100);
      }
      stop() {}
      abort() {}
    }
    Object.assign(window, { SpeechRecognition: FakeSpeechRecognition, webkitSpeechRecognition: FakeSpeechRecognition });
  });

  await seedDemoHousehold(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/add");
  await page.getByRole("button", { name: "Cargar por voz" }).click();

  const list = page.getByRole("list", { name: "2 gastos para revisar" });
  await expect(list).toBeVisible();
  const rows = list.getByRole("listitem");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0).getByRole("button", { name: "Brou Débito" })).toBeVisible();
  await expect(rows.nth(1).getByRole("button", { name: "Brou Débito" })).toBeVisible();

  // Categorías sin reconocer: se eligen a mano.
  for (let i = 0; i < 2; i++) {
    const chip = rows.nth(i).getByRole("button", { name: "Elegí categoría" });
    if (await chip.count()) {
      await chip.click();
      await rows.nth(i).getByRole("option").first().click();
    }
  }
  await expect(page.getByRole("button", { name: "Elegí categoría" })).toHaveCount(0);

  await page.waitForTimeout(500);
  await page.screenshot({ path: testInfo.outputPath("voice-multi-375x812.png") });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: testInfo.outputPath("voice-multi-1440x900.png") });
  await page.setViewportSize({ width: 375, height: 812 });

  await page.getByRole("button", { name: "Guardar 2" }).click();
  await expect(page.getByText("2 gastos guardados")).toBeVisible();
  await expect(page.getByRole("button", { name: "Deshacer" })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("voice-multi-saved-375x812.png") });
});
