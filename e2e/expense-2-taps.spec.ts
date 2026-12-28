import { test, expect } from "@playwright/test";
import { seedDemoHousehold } from "./helpers";

/**
 * Bloque C, camino feliz: monto + una categoría frecuente guarda el gasto
 * sin pasar por la grilla de categorías (C2) ni un botón "Guardar" explícito
 * — `docs/perze-plan-redesign-first-5-blocks.md` § Fase 5 fija 2,90 s / 2
 * decisiones como presupuesto. Acá cronometramos el camino real, sin
 * afirmar el número humano del doc (un test headless no tiene el mismo
 * tiempo de reacción), pero sí el techo que atraparía una regresión.
 */
test("gasto en 2 taps: monto + categoría frecuente guarda sin pasos extra", async ({ page }) => {
  await seedDemoHousehold(page);

  await page.goto("/add");
  await expect(page.getByRole("button", { name: "Supermercado" })).toBeVisible();

  const start = Date.now();

  // Tap 1 (compuesto): el monto se escribe en el keypad.
  await page.getByRole("button", { name: "5", exact: true }).click();
  await page.getByRole("button", { name: "0", exact: true }).click();
  await page.getByRole("button", { name: "0", exact: true }).click();

  // Tap 2: la categoría frecuente guarda directo — nunca se toca "Siguiente"/"Guardar".
  await page.getByRole("button", { name: "Supermercado" }).click();

  // El toast de guardado resume el movimiento (`capture.savedSummary.expense`, v0.48.0).
  await expect(page.getByText(/^Gasto .*500,00 · Supermercado$/)).toBeVisible();
  const elapsedMs = Date.now() - start;

  await page.waitForURL("/");

  console.log(`[cronómetro] gasto en 2 taps: ${elapsedMs}ms`);
  expect(elapsedMs).toBeLessThan(5000);
});

/**
 * #130 — el keypad acepta el teclado físico: dígitos, `,` (separador del
 * locale del demo, es-UY), Backspace y Enter = acción primaria solo si está
 * habilitada. También corre en mobile-chromium, donde el keypad en pantalla
 * convive con el teclado.
 */
test("teclado físico: 1234,5 en el keypad; Enter no hace nada con el botón deshabilitado", async ({ page }) => {
  await seedDemoHousehold(page);

  await page.goto("/add");
  await expect(page.getByRole("button", { name: "Cargar por voz" })).toBeVisible();

  await page.keyboard.type("1234,5");
  await expect(page.getByRole("status").filter({ hasText: /1\.234,5/ })).toHaveCount(1);

  await page.keyboard.press("Backspace");
  await expect(page.getByRole("status").filter({ hasText: /1\.234(?!,5)/ })).toHaveCount(1);
  await page.keyboard.type("5");

  // Un gasto sin categoría no se puede guardar: el botón sigue deshabilitado
  // y Enter no guarda ni cambia de paso.
  await expect(page.getByRole("button", { name: "Siguiente" })).toBeDisabled();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Movimiento guardado")).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: /1\.234,5/ })).toHaveCount(1);
});

test("teclado físico: Enter guarda una transferencia con el monto tipeado", async ({ page }) => {
  await seedDemoHousehold(page);

  await page.goto("/add");
  await expect(page.getByRole("button", { name: "Cargar por voz" })).toBeVisible();
  // Una transferencia no pide categoría: el botón se habilita con el monto.
  await page.getByRole("radio", { name: "Transferencia" }).click();

  await page.keyboard.type("100");
  await expect(page.getByRole("button", { name: "Guardar" })).toBeEnabled();
  await page.keyboard.press("Enter");

  // Guardar cierra la captura y vuelve al home; el movimiento queda en el outbox local.
  await page.waitForURL("/");
  await expect(page.getByText("1 pendiente")).toBeVisible();
});
