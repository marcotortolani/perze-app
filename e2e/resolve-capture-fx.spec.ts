import { test, expect, type Page } from "@playwright/test";
import { seedDemoHousehold } from "./helpers";

const ACCOUNT = /^Itaú Caja de Ahorro/;

/**
 * Saldo de la cuenta en centésimos, leído de su fila en `/accounts`. El demo
 * siembra saldos al azar: solo se comparan diferencias.
 */
async function accountBalance(page: Page): Promise<bigint> {
  await page.goto("/accounts");
  const text = await page.getByRole("button", { name: ACCOUNT }).innerText();
  const match = /(−)?[^\d−\n]*([\d.]+),(\d{2})/.exec(text);
  if (!match) throw new Error(`Sin saldo en la fila: ${text}`);
  const cents = BigInt(match[2]!.replaceAll(".", "") + match[3]!);
  return match[1] ? -cents : cents;
}

async function resolveWithRate40(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Resolver tipo de cambio" }).click();
  const sheet = page.getByRole("dialog");
  const confirm = sheet.getByRole("button", { name: "Confirmar tipo de cambio" });
  // Sin cotización arranca en 0: no se puede confirmar.
  await expect(confirm).toBeDisabled();
  await sheet.getByRole("button", { name: "Editar el tipo de cambio con el teclado" }).click();
  await sheet.getByRole("button", { name: "4", exact: true }).click();
  await sheet.getByRole("button", { name: "0", exact: true }).click();
  await sheet.getByRole("button", { name: "Listo" }).click();
  await expect(sheet.getByTestId("capture-fx-result")).toContainText("400,00");
  await confirm.click();
}

/** #055 — resolver desde el detalle una captura en otra moneda sin cotización. */
test("resolver la cotización original acredita el monto y el saldo, con Deshacer", async ({ page, context }) => {
  test.setTimeout(120_000);
  await context.route("**/api/fx*", (route) => route.abort());
  // Tras el primer guardado aparece la invitación a instalar y tapa la pantalla.
  await page.addLocatorHandler(page.getByRole("heading", { name: "Instalá PERZE" }), () => page.getByRole("button", { name: "Ahora no" }).click());
  await seedDemoHousehold(page);
  const before = await accountBalance(page);

  await page.goto("/");
  await page.getByRole("link", { name: "Agregar" }).click();
  await page.getByRole("button", { name: "1", exact: true }).click();
  await page.getByRole("button", { name: "0", exact: true }).click();
  await page.getByRole("button", { name: /·|Elegir cuenta/ }).last().click();
  // Dentro del diálogo: la misma cuenta está también en el carrusel del Inicio, detrás.
  await page.getByRole("dialog").getByRole("button", { name: ACCOUNT }).click();
  await page.getByRole("button", { name: "Cambiar la moneda del monto" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /^USD/ }).click();
  await page.getByRole("button", { name: "Supermercado", exact: true }).click();
  await page.waitForURL("/");

  expect(await accountBalance(page)).toBe(before);
  await page.getByRole("button", { name: ACCOUNT }).click();
  await page.getByText("Supermercado").first().click();
  const unresolved = page.getByText("Sin cotización USD → UYU");
  await expect(unresolved).toBeVisible();
  const detailUrl = page.url();

  await resolveWithRate40(page);
  await expect(page.getByText("1 USD = 40 UYU")).toBeVisible();
  await expect(page.getByText(/400,00/).first()).toBeVisible();
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(unresolved).toBeVisible();
  await expect(page.getByText(/400,00/)).toHaveCount(0);
  expect(await accountBalance(page)).toBe(before);

  await page.goto(detailUrl);
  await resolveWithRate40(page);
  await expect(page.getByText("1 USD = 40 UYU")).toBeVisible();
  expect(await accountBalance(page)).toBe(before - 40_000n);
});
