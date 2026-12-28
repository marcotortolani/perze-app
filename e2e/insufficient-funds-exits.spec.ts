import { expect, test, type Page } from "@playwright/test";
import { seedDemoHousehold } from "./helpers";

/**
 * #057 — el aviso de saldo insuficiente propone la salida también en
 * transferencias, `PayCardSheet` y un gasto en otra moneda sin cotización.
 *
 * Demo puro (sin cotizaciones cacheadas). Igual que `demo-no-supabase.spec.ts`,
 * se corre contra una URL ficticia:
 *
 *   NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:9 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=dummy PW_ONLY_DEV=1 \
 *     pnpm e2e e2e/insufficient-funds-exits.spec.ts --project=mobile-chromium
 */

const CARD_ID = "0190f000-0000-7000-8000-000000000057";

/** Fija saldos y agrega una tarjeta en UYU con deuda (el seed del demo no trae ninguna). */
async function prepareAccounts(page: Page, balances: Record<string, string>): Promise<void> {
  await page.evaluate(
    ({ balances, cardId }) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("perze");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction("accounts", "readwrite");
          tx.oncomplete = () => {
            open.result.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
          const store = tx.objectStore("accounts");
          const all = store.getAll();
          all.onsuccess = () => {
            for (const row of all.result) {
              if (row.name in balances) store.put({ ...row, currentBalance: BigInt(balances[row.name]!) });
            }
            const cash = all.result.find((row) => row.name === "Efectivo");
            store.put({ ...cash, id: cardId, name: "Visa", kind: "credit_card", currentBalance: -500_000n, openingBalance: 0n, sortOrder: 99 });
          };
        };
      }),
    { balances, cardId: CARD_ID },
  );
}

async function balanceOf(page: Page, name: string): Promise<string> {
  return page.evaluate(
    (name) =>
      new Promise<string>((resolve, reject) => {
        const open = indexedDB.open("perze");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const all = open.result.transaction("accounts").objectStore("accounts").getAll();
          all.onsuccess = () => {
            open.result.close();
            resolve(String(all.result.find((row) => row.name === name)?.currentBalance));
          };
        };
      }),
    name,
  );
}

async function type(page: Page, digits: string): Promise<void> {
  for (const digit of digits) await page.getByRole("button", { name: digit, exact: true }).last().click();
}

const notice = (page: Page) => page.getByRole("status").filter({ hasText: /alcanza|saldo|faltan/ });

async function openTransfer(page: Page, from: RegExp, to: RegExp): Promise<void> {
  await page.goto("/add");
  await page.getByText("Transferencia", { exact: true }).click();
  await page.getByRole("button", { name: /^DESDE/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: from }).click();
  await page.getByRole("button", { name: /^HACIA/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: to }).click();
}

test("transferencia sin saldo: cargar el ingreso devuelve la transferencia completa y se puede guardar", async ({ page }) => {
  await seedDemoHousehold(page);
  await prepareAccounts(page, { Efectivo: "0", "Mercado Pago": "0", "Itaú Caja de Ahorro": "0", "Brou Débito": "10000000" });
  await openTransfer(page, /Efectivo/, /Mercado Pago/);
  await type(page, "500");

  await expect(notice(page)).toContainText("para esta transferencia");
  await expect(page.getByRole("button", { name: "Guardar" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Ajustar saldo" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Usar Brou Débito" })).toBeVisible();

  await page.getByRole("button", { name: "Cargar ingreso" }).click();
  await expect(page.getByText(/para poder hacer tu transferencia de/)).toBeVisible();
  await page.getByRole("button", { name: "Otras" }).click();
  await page.getByRole("button", { name: /Sueldo|Salario/ }).first().click();

  await expect(page.getByRole("button", { name: /^DESDE/ })).toContainText("Efectivo");
  await expect(page.getByRole("button", { name: /Mercado Pago/ })).toBeVisible();
  await expect.poll(() => balanceOf(page, "Efectivo")).toBe("50000");
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect.poll(() => balanceOf(page, "Efectivo")).toBe("0");
  await expect.poll(() => balanceOf(page, "Mercado Pago")).toBe("50000");
});

test("transferencia sin saldo: usar otra cuenta conserva el monto y el destino", async ({ page }) => {
  await seedDemoHousehold(page);
  await prepareAccounts(page, { Efectivo: "0", "Mercado Pago": "10000000", "Itaú Caja de Ahorro": "0", "Brou Débito": "60000" });
  await openTransfer(page, /Efectivo/, /Mercado Pago/);
  await type(page, "500");
  // El destino tiene saldo de sobra, pero no es una salida.
  await expect(page.getByRole("button", { name: "Usar Mercado Pago" })).toHaveCount(0);
  await page.getByRole("button", { name: "Usar Brou Débito" }).click();
  await expect(page.getByRole("button", { name: /^DESDE/ })).toContainText("Brou Débito");
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect.poll(() => balanceOf(page, "Brou Débito")).toBe("10000");
  await expect.poll(() => balanceOf(page, "Mercado Pago")).toBe("10050000");
});

test("pagar la tarjeta sin saldo: ajustar saldo desbloquea el pago y cargar ingreso llega precargado", async ({ page }) => {
  await seedDemoHousehold(page);
  await prepareAccounts(page, { Efectivo: "100000", "Mercado Pago": "0", "Itaú Caja de Ahorro": "0", "Brou Débito": "10000000" });
  const openPayment = async () => {
    await page.goto(`/accounts?account=${CARD_ID}`);
    await page.getByText("Pagar tarjeta").click();
    await page.getByRole("dialog").getByRole("button", { name: /^Efectivo/ }).click();
  };
  await openPayment();
  await expect(notice(page)).toContainText("para este pago");
  await expect(page.getByRole("button", { name: "Confirmar pago" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Usar Brou Débito" })).toBeVisible();

  await page.getByRole("button", { name: "Ajustar saldo" }).click();
  await expect(page.getByText(/Para cargar este pago necesitás/)).toBeVisible();
  await type(page, "6000");
  await page.getByRole("button", { name: "Crear ajuste" }).click();
  await expect(page.getByRole("button", { name: "Confirmar pago" })).toBeEnabled();

  await prepareAccounts(page, { Efectivo: "100000" });
  await page.reload();
  await openPayment();
  await page.getByRole("button", { name: "Cargar ingreso" }).click();
  await page.waitForURL(/\/add\?prefillKind=income/);
  await expect(page.getByRole("button", { name: "Efectivo · UYU" })).toBeVisible();
  await expect(page.getByText(/4\.000/).first()).toBeVisible();
});

async function openUyuExpenseOnUsdAccount(page: Page): Promise<void> {
  await page.goto("/add");
  await page.getByRole("button", { name: /· UYU$/ }).last().click();
  await page.getByRole("dialog").getByRole("button", { name: /Ahorros USD/ }).click();
  await page.getByRole("button", { name: "Cambiar la moneda del monto" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /UYU/ }).first().click();
  await type(page, "500");
}

test("gasto en UYU sin cotización, cuenta en USD sin saldo: se bloquea y propone la cuenta en UYU", async ({ page }) => {
  await seedDemoHousehold(page);
  await prepareAccounts(page, { "Ahorros USD": "0", Efectivo: "0", "Mercado Pago": "0", "Itaú Caja de Ahorro": "0", "Brou Débito": "60000" });
  await openUyuExpenseOnUsdAccount(page);
  await expect(notice(page)).toContainText("Ahorros USD no tiene saldo para este gasto");
  await page.getByRole("button", { name: "Supermercado" }).click();
  await expect(page.getByRole("button", { name: "Guardar" })).toBeDisabled();

  await page.getByRole("button", { name: "Usar Brou Débito" }).click();
  await page.getByRole("button", { name: "Guardar" }).click();
  // 500 UYU salen como 500 UYU: el monto no se reinterpreta.
  await expect.poll(() => balanceOf(page, "Brou Débito")).toBe("10000");
  expect(await balanceOf(page, "Ahorros USD")).toBe("0");
});

test("gasto en UYU sin cotización, cuenta en USD con saldo: avisa sin bloquear", async ({ page }) => {
  await seedDemoHousehold(page);
  await prepareAccounts(page, { "Ahorros USD": "50000" });
  await openUyuExpenseOnUsdAccount(page);
  await expect(notice(page)).toContainText("Falta el tipo de cambio");
  await expect(page.getByRole("button", { name: "Cargar tipo de cambio" })).toBeVisible();
  await page.getByRole("button", { name: "Supermercado" }).click();
  await expect(page.getByText("Guardado sin tipo de cambio — se resuelve solo al reconectar.")).toBeVisible();
});
