import { test, expect, type Page } from "@playwright/test";
import { seedDemoHousehold } from "./helpers";

/** Card #136 — cerrar "Nueva cuenta" con campos tocados ofrece Deshacer, y Deshacer reabre con los datos. */

// El dev server compila varias rutas la primera vez que se tocan.
test.setTimeout(60_000);

async function openAndFill(page: Page) {
  await page.getByRole("button", { name: /nueva cuenta/i }).first().click();
  await page.waitForURL("**/accounts/new");
  await page.getByText("Caja de ahorro", { exact: true }).click();
  await page.getByLabel("Nombre").fill("Viaje");
  await page.getByRole("switch").first().click();
}

async function undoAndExpectRestored(page: Page, screenshotPath: string) {
  await expect(page).toHaveURL(/\/accounts$/);
  await expect(page.getByText("Borrador descartado")).toBeVisible();
  await page.screenshot({ path: screenshotPath });
  await page.getByRole("button", { name: "Deshacer" }).click();
  await page.waitForURL("**/accounts/new");
  await expect(page.getByLabel("Nombre")).toHaveValue("Viaje");
  await expect(page.getByText(/Caja de ahorro · cambiar/)).toBeVisible();
  await expect(page.getByRole("switch").first()).toHaveAttribute("aria-checked", "false");
}

test("mobile: la X con campos tocados descarta y Deshacer restaura", async ({ page }, testInfo) => {
  await seedDemoHousehold(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/accounts");
  await openAndFill(page);
  await page.getByRole("button", { name: "Volver", exact: true }).click();
  await page.getByRole("button", { name: "Cerrar", exact: true }).click();
  await undoAndExpectRestored(page, testInfo.outputPath("discard-375x812.png"));
  await page.screenshot({ path: testInfo.outputPath("restored-375x812.png") });
});

for (const source of ["esc", "x"] as const) {
  test(`desktop: ${source} con campos tocados descarta y Deshacer restaura`, async ({ page }, testInfo) => {
    await seedDemoHousehold(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/accounts");
    await openAndFill(page);
    if (source === "esc") await page.keyboard.press("Escape");
    else await page.getByRole("dialog").getByRole("button", { name: "Cerrar", exact: true }).click();
    await undoAndExpectRestored(page, testInfo.outputPath("discard-1440x900.png"));
    await page.screenshot({ path: testInfo.outputPath("restored-1440x900.png") });

    // El borrador restaurado se puede volver a descartar y deshacer.
    await page.keyboard.press("Escape");
    await expect(page).toHaveURL(/\/accounts$/);
    await expect(page.getByText("Borrador descartado")).toBeVisible();
  });
}

test("desktop: sin campos tocados, Esc cierra sin toast", async ({ page }) => {
  await seedDemoHousehold(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/accounts");
  await page.getByRole("button", { name: /nueva cuenta/i }).first().click();
  await page.waitForURL("**/accounts/new");
  await page.getByText("Caja de ahorro", { exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/accounts$/);
  await expect(page.getByText("Borrador descartado")).toHaveCount(0);
});
