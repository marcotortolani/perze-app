import { expect, test, type Locator, type Page } from "@playwright/test";
import { enableModule, seedDemoHousehold } from "./helpers";

/**
 * #112 — el tab bar mobile se oculta al bajar y vuelve al subir, en modo demo, hermético.
 *
 * Mismo procedimiento que `invoicing.spec.ts` (URL ficticia, nunca la base real):
 *
 *   lsof -iTCP:3100 -sTCP:LISTEN   # vacío: si hay un `next dev` con el .env.local real, cortarlo antes
 *   NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:9 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=dummy PW_ONLY_DEV=1 \
 *     pnpm e2e e2e/tabbar-scroll.spec.ts --project=mobile-chromium
 *
 * Cualquier pedido a Supabase o a `/api/(fx|prices|instruments)` se aborta y hace fallar el test.
 * No hay proyecto desktop: el caso de 1440 px sobrescribe el viewport dentro de `mobile-chromium`.
 */
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";

function isSupabaseHost(hostname: string): boolean {
  return hostname.endsWith(".supabase.co") || hostname === new URL(SUPABASE_URL).hostname;
}

test.beforeAll(() => {
  if (!SUPABASE_URL) throw new Error("NEXT_PUBLIC_SUPABASE_URL tiene que estar definida (URL ficticia).");
  if (new URL(SUPABASE_URL).hostname.endsWith(".supabase.co")) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL apunta a un Supabase real: este e2e solo corre con una URL ficticia.");
  }
});

/** Aborta todo pedido a Supabase o a `/api/(fx|prices|instruments)` y devuelve los que se intentaron. */
async function installGuard(page: Page): Promise<string[]> {
  const hits: string[] = [];
  const context = page.context();
  await context.route(
    (url) => isSupabaseHost(url.hostname) || /^\/api\/(fx|prices|instruments)(\/|$)/.test(url.pathname),
    (route) => {
      hits.push(`${route.request().method()} ${route.request().url()}`);
      return route.abort();
    },
  );
  await context.routeWebSocket(
    (url) => isSupabaseHost(url.hostname),
    (ws) => {
      hits.push(`WS ${ws.url()}`);
      return ws.close();
    },
  );
  return hits;
}

const slot = (page: Page): Locator => page.locator("[data-tabbar]");
/** #115 — el slot del header comparte estado con el del tab bar (#120: ambos superpuestos, de alto fijo). */
const headerSlot = (page: Page): Locator => page.locator("[data-header]");
const fab = (page: Page): Locator => page.getByRole("link", { name: "Agregar" });

/** El estado que publica el shell. */
const tabBarState = (page: Page) => slot(page).getAttribute("data-tabbar");

/**
 * Header oculto de verdad: el `<header>` quedó fuera de pantalla, por detrás de la franja de safe area (en el e2e vale 0).
 * Se mide contra el tope del slot, no contra 0: en dev hay una franja "TEST" encima del shell que lo desplaza.
 */
async function headerIsCollapsed(page: Page): Promise<boolean> {
  const slotBox = await headerSlot(page).boundingBox();
  const headerBox = await page.locator("[data-header] header").boundingBox();
  if (!slotBox || !headerBox) return false;
  return headerBox.y + headerBox.height <= slotBox.y + 1;
}

async function headerIsExpanded(page: Page): Promise<boolean> {
  const slotBox = await headerSlot(page).boundingBox();
  const headerBox = await page.locator("[data-header] header").boundingBox();
  if (!slotBox || !headerBox) return false;
  return headerBox.y >= slotBox.y - 1 && headerBox.y + headerBox.height > slotBox.y + 1;
}

/**
 * #120 — huella del layout del scroller de la pantalla: alto visible, alto total y posición del primer hijo en
 * coordenadas del contenido (no depende del scroll). Ocultar o mostrar las barras no puede cambiar ninguna.
 */
async function layoutProbe(page: Page): Promise<{ clientHeight: number; scrollHeight: number; firstOffset: number }> {
  return page.evaluate(() => {
    const main = document.querySelector("main");
    if (!main) throw new Error("sin <main>");
    const candidates = [main, ...Array.from(main.querySelectorAll<HTMLElement>("*"))].filter((el) => {
      const overflowY = getComputedStyle(el).overflowY;
      return (overflowY === "auto" || overflowY === "scroll") && el.scrollHeight - el.clientHeight > 80;
    });
    const scroller = candidates.sort((a, b) => b.scrollHeight - b.clientHeight - (a.scrollHeight - a.clientHeight))[0];
    const first = scroller?.firstElementChild;
    if (!scroller || !first) throw new Error("ningún scroller con recorrido");
    const offset = first.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
    return { clientHeight: scroller.clientHeight, scrollHeight: scroller.scrollHeight, firstOffset: Math.round(offset) };
  });
}

/** Oculto de verdad: el "+" quedó fuera del viewport (el `nav` se desplaza con `transform`). */
async function fabIsOffscreen(page: Page): Promise<boolean> {
  const box = await fab(page).boundingBox();
  const viewport = page.viewportSize();
  if (!box || !viewport) return false;
  return box.y >= viewport.height - 1;
}

async function fabIsOnscreen(page: Page): Promise<boolean> {
  const box = await fab(page).boundingBox();
  const viewport = page.viewportSize();
  if (!box || !viewport) return false;
  return box.y + box.height <= viewport.height + 1 && box.y < viewport.height - box.height / 2;
}

/**
 * Scroll real del contenedor que scrollea la pantalla (el de mayor recorrido dentro de `<main>`): `scrollTop`
 * dispara el mismo evento `scroll` que un gesto. Devuelve la posición resultante.
 */
async function scrollScreenBy(page: Page, dy: number): Promise<number> {
  return page.evaluate((delta) => {
    const main = document.querySelector("main");
    if (!main) throw new Error("sin <main>");
    const candidates = [main, ...Array.from(main.querySelectorAll<HTMLElement>("*"))].filter((el) => {
      const overflowY = getComputedStyle(el).overflowY;
      return (overflowY === "auto" || overflowY === "scroll") && el.scrollHeight - el.clientHeight > 80;
    });
    const scroller = candidates.sort((a, b) => b.scrollHeight - b.clientHeight - (a.scrollHeight - a.clientHeight))[0];
    if (!scroller) throw new Error("ningún scroller con recorrido: faltan filas demo");
    scroller.scrollTop += delta;
    return scroller.scrollTop;
  }, dy);
}

/** Baja en pasos hasta que la barra se oculta (los primeros pasos pueden caer en el bloqueo posterior a un cambio). */
async function scrollDownUntilHidden(page: Page): Promise<void> {
  // Con las filas demo a medio pintar el recorrido es corto ("contenido corto" nunca oculta) y los pasos topan con el final:
  // se espera a que el scroller tenga recorrido de sobra antes de empezar.
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const main = document.querySelector("main");
          if (!main) return 0;
          return Math.max(0, ...[main, ...Array.from(main.querySelectorAll<HTMLElement>("*"))].filter((el) => ["auto", "scroll"].includes(getComputedStyle(el).overflowY)).map((el) => el.scrollHeight - el.clientHeight));
        }),
      { intervals: [200], timeout: 20_000 },
    )
    .toBeGreaterThan(200);
  // Se parte siempre de arriba: desde cerca del final los pasos de 30 px topan con el tope y nunca acumulan los 48 px que ocultan.
  await scrollScreenBy(page, -100_000);
  await expect
    .poll(async () => {
      // En dev, justo después de `goto` el `<main>` o las filas demo pueden no estar pintados: se reintenta.
      const ok = await scrollScreenBy(page, 30).then(() => true, () => false);
      return ok ? tabBarState(page) : "pending";
    }, { intervals: [120], timeout: 10_000 })
    .toBe("hidden");
  await expect.poll(() => fabIsOffscreen(page), { timeout: 5_000 }).toBe(true);
}

/** Sube en pasos chicos hasta que la barra vuelve. */
async function scrollUpUntilVisible(page: Page, step: number): Promise<void> {
  await expect
    .poll(async () => {
      await scrollScreenBy(page, -step);
      return tabBarState(page);
    }, { intervals: [450], timeout: 15_000 })
    .toBe("visible");
  await expect.poll(() => fabIsOnscreen(page), { timeout: 5_000 }).toBe(true);
}

/**
 * Espera N frames de render (no tiempo fijo de pared): deja correr la animación de 320 ms, el rAF del hook y el bloqueo posterior
 * a un cambio sin depender de la velocidad de la máquina. Antes: `waitForTimeout`.
 */
async function settle(page: Page, frames = 30): Promise<void> {
  await page.evaluate(
    (n) =>
      new Promise<void>((resolve) => {
        let left = n;
        const tick = () => (--left <= 0 ? resolve() : requestAnimationFrame(tick));
        requestAnimationFrame(tick);
      }),
    frames,
  );
}

/**
 * Suma 40 clones de movimientos en el Dexie demo (local, sin outbox) para que `/transactions` tenga recorrido de sobra: con el seed
 * solo, el alto total de la lista (virtualizada, estima 68 px por fila y luego mide) varía entre corridas y a veces queda por debajo
 * de "contenido corto", donde las barras nunca se ocultan. Espera a que el seed haya escrito movimientos.
 */
async function inflateTransactions(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            new Promise<number>((resolve) => {
              const open = indexedDB.open("perze");
              open.onerror = () => resolve(0);
              open.onsuccess = () => {
                const count = open.result.transaction("transactions").objectStore("transactions").count();
                count.onsuccess = () => resolve(count.result);
                count.onerror = () => resolve(0);
              };
            }),
        ),
      { intervals: [200], timeout: 15_000 },
    )
    .toBeGreaterThan(4);
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("perze");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction("transactions", "readwrite");
          const store = tx.objectStore("transactions");
          const all = store.getAll();
          all.onsuccess = () => {
            const rows = all.result as Array<Record<string, unknown>>;
            for (let i = 0; i < 40; i++) {
              const base = rows[i % rows.length];
              if (base) store.put({ ...base, id: crypto.randomUUID() });
            }
          };
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        };
      }),
  );
}

/** Suma 30 clones de la factura 0001 en el Dexie demo (local, sin outbox) para que `/invoices` scrollee. */
async function inflateInvoices(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("perze");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction("invoices", "readwrite");
          const store = tx.objectStore("invoices");
          const all = store.getAll();
          all.onsuccess = () => {
            const base = (all.result as Array<Record<string, unknown>>).find((r) => r.number === "0001");
            if (!base) {
              reject(new Error("falta la factura 0001"));
              return;
            }
            for (let i = 0; i < 30; i++) {
              store.put({ ...base, id: crypto.randomUUID(), number: String(100 + i).padStart(4, "0") });
            }
          };
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        };
      }),
  );
}

/**
 * Sin `scrollHeight`: el virtualizador de Movimientos recalcula su alto total al medir filas nuevas, y eso no depende de las barras.
 * El alto visible del scroller y el offset del primer hijo sí tienen que ser idénticos.
 */
const stable = (p: { clientHeight: number; firstOffset: number }) => ({ clientHeight: p.clientHeight, firstOffset: p.firstOffset });
const stableLayout = async (page: Page) => stable(await layoutProbe(page));

async function openSeededInvoices(page: Page): Promise<void> {
  await enableModule(page, "Facturación");
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<boolean>((resolve) => {
            const open = indexedDB.open("perze");
            open.onerror = () => resolve(false);
            open.onsuccess = () => {
              // La marca y las facturas de ejemplo (borrador, 0001, 0002) en la misma lectura.
              const tx = open.result.transaction(["meta", "invoices"]);
              const marker = tx.objectStore("meta").get("demo:invoicing-seeded");
              const rows = tx.objectStore("invoices").getAll();
              tx.onerror = () => resolve(false);
              tx.oncomplete = () => {
                const numbers = (rows.result as Array<{ number: string | null }>).map((r) => r.number);
                resolve(marker.result !== undefined && numbers.includes("0001") && numbers.includes("0002"));
              };
            };
          }),
      ),
    )
    .toBe(true);
}

test.describe("mobile", () => {
  test("Movimientos: baja oculta barra y +, subir un poco los trae, arriba de todo se ve", async ({ page }) => {
    const hits = await installGuard(page);
    await seedDemoHousehold(page);
    await inflateTransactions(page);
    await page.goto("/transactions");
    await expect(slot(page)).toHaveAttribute("data-tabbar", "visible");
    await expect(fab(page)).toBeVisible();
    await expect.poll(() => fabIsOnscreen(page)).toBe(true);

    await scrollDownUntilHidden(page);
    // #115 — el header baja de estado con la barra y se traslada fuera de pantalla.
    await expect(headerSlot(page)).toHaveAttribute("data-header", "hidden");
    await expect.poll(() => headerIsCollapsed(page)).toBe(true);

    // Subir un poco (no hasta arriba de todo) vuelve a mostrarla. Se baja 40 px más y se suben 12 (menos que el umbral de 24),
    // siempre relativo a la posición actual: no depende del recorrido total, que el virtualizador cambia al medir filas.
    await expect(slot(page)).toHaveAttribute("data-tabbar", "hidden");
    await scrollScreenBy(page, 40);
    await scrollScreenBy(page, -12);
    await expect(slot(page)).toHaveAttribute("data-tabbar", "hidden");
    // Pasos de 20 px cada 450 ms (más que el bloqueo posterior al cambio, 320 ms): a los ~24 px acumulados vuelve.
    await scrollUpUntilVisible(page, 20);
    expect(await scrollScreenBy(page, 0)).toBeGreaterThan(30);
    await expect(headerSlot(page)).toHaveAttribute("data-header", "visible");
    await expect.poll(() => headerIsExpanded(page)).toBe(true);

    // Se oculta de nuevo y, arriba de todo (zona de 64 px), siempre se ve.
    await scrollDownUntilHidden(page);
    // Se espera a que venza el bloqueo posterior al cambio (320 ms) y se salta arriba de todo.
    await settle(page, 27);
    await scrollScreenBy(page, -2000);
    await expect(slot(page)).toHaveAttribute("data-tabbar", "visible");
    expect(await scrollScreenBy(page, 0)).toBe(0);
    await expect.poll(() => fabIsOnscreen(page)).toBe(true);
    await expect(headerSlot(page)).toHaveAttribute("data-header", "visible");

    expect(hits, `pedidos a Supabase en demo:\n${hits.join("\n")}`).toEqual([]);
  });

  test("ocultar y mostrar las barras no mueve el contenido ni cambia el alto del scroller", async ({ page }) => {
    const hits = await installGuard(page);
    await seedDemoHousehold(page);
    await inflateTransactions(page);
    await page.goto("/transactions");
    await expect(slot(page)).toHaveAttribute("data-tabbar", "visible");
    await expect.poll(() => scrollScreenBy(page, 0).then(() => true, () => false)).toBe(true);
    const before = await layoutProbe(page);

    await scrollDownUntilHidden(page);
    await expect.poll(() => headerIsCollapsed(page)).toBe(true);
    // Terminada la animación (320 ms), el layout es idéntico: nada saltó.
    await settle(page, 27);
    expect(await stableLayout(page)).toEqual(stable(before));

    await scrollUpUntilVisible(page, 20);
    await settle(page, 27);
    expect(await stableLayout(page)).toEqual(stable(before));

    expect(hits, `pedidos a Supabase en demo:\n${hits.join("\n")}`).toEqual([]);
  });

  test("bajar hasta el final deja las barras ocultas (no reaparecen)", async ({ page }) => {
    const hits = await installGuard(page);
    await seedDemoHousehold(page);
    await inflateTransactions(page);
    await page.goto("/transactions");
    await scrollDownUntilHidden(page);
    await settle(page, 27);
    await scrollScreenBy(page, 5000);
    await settle(page, 36);
    await scrollScreenBy(page, 5000);
    await settle(page, 36);
    await expect(slot(page)).toHaveAttribute("data-tabbar", "hidden");
    await expect(headerSlot(page)).toHaveAttribute("data-header", "hidden");
    await expect.poll(() => fabIsOffscreen(page)).toBe(true);

    expect(hits, `pedidos a Supabase en demo:\n${hits.join("\n")}`).toEqual([]);
  });

  test("el foco del teclado en el header lo muestra, y cambiar de ruta lo devuelve", async ({ page }) => {
    const hits = await installGuard(page);
    await seedDemoHousehold(page);
    await inflateTransactions(page);
    await page.goto("/transactions");
    await scrollDownUntilHidden(page);
    await expect(headerSlot(page)).toHaveAttribute("data-header", "hidden");

    // Mismo `onFocus` que el tab bar: el foco entra al header (buscar) y vuelve todo.
    await page.getByRole("button", { name: "Buscar" }).focus();
    await expect(headerSlot(page)).toHaveAttribute("data-header", "visible");
    await expect(slot(page)).toHaveAttribute("data-tabbar", "visible");

    await page.getByRole("button", { name: "Buscar" }).blur();
    await settle(page, 27);
    await scrollDownUntilHidden(page);
    // `dispatchEvent`: en dev el indicador de Next (`nextjs-portal`, abajo a la izquierda) tapa el primer tab y
    // `click()` real se queda reintentando; el evento llega igual al `<a>` y navega por el router.
    await page.getByRole("link", { name: "Dashboard" }).dispatchEvent("click");
    await expect(headerSlot(page)).toHaveAttribute("data-header", "visible");
    await expect(slot(page)).toHaveAttribute("data-tabbar", "visible");

    expect(hits, `pedidos a Supabase en demo:\n${hits.join("\n")}`).toEqual([]);
  });

  test("Facturas: 'Nueva factura' baja al ocultarse la barra y sube al volver", async ({ page }) => {
    const hits = await installGuard(page);
    await seedDemoHousehold(page);
    await openSeededInvoices(page);
    await inflateInvoices(page);
    await page.goto("/invoices");

    const newInvoice = page.getByRole("button", { name: "Nueva factura" });
    await expect(newInvoice).toBeVisible();
    await expect(page.getByRole("button", { name: /^Factura 0129/ })).toHaveCount(1);
    const yVisible = (await newInvoice.boundingBox())!.y;

    await scrollDownUntilHidden(page);
    // El botón (`chrome-follow-bottom`) baja con la barra, trasladado `--tabbar-height` (64 px).
    await expect.poll(async () => (await newInvoice.boundingBox())!.y).toBeGreaterThan(yVisible + 20);
    // #138 — oculta la barra, el botón apoya en el margen estándar (`--screen-padding`, 20 px,
    // sobre la safe area, que en Playwright es 0): antes quedaba 26 px arriba (el despeje del FAB).
    const vh = page.viewportSize()!.height;
    await expect
      .poll(async () => {
        const b = (await newInvoice.boundingBox())!;
        return Math.round(vh - (b.y + b.height));
      })
      .toBe(20);

    await scrollUpUntilVisible(page, 30);
    await expect.poll(async () => Math.abs((await newInvoice.boundingBox())!.y - yVisible)).toBeLessThan(2);

    expect(hits, `pedidos a Supabase en demo:\n${hits.join("\n")}`).toEqual([]);
  });

  test("con un input enfocado la barra no cambia de estado", async ({ page }) => {
    const hits = await installGuard(page);
    await seedDemoHousehold(page);
    await openSeededInvoices(page);
    await inflateInvoices(page);
    await page.goto("/invoices");
    await expect(page.getByRole("button", { name: /^Factura 0129/ })).toHaveCount(1);

    // Visible + foco en el buscador: bajar mucho no la oculta.
    await page.getByRole("textbox", { name: "Buscar cliente, número o importe" }).focus();
    await scrollScreenBy(page, 400);
    await scrollScreenBy(page, 200);
    // Margen para que un `hidden` mal disparado alcance a reflejarse (lock + rAF).
    await settle(page, 36);
    await scrollScreenBy(page, 200);
    await expect(slot(page)).toHaveAttribute("data-tabbar", "visible");
    await expect.poll(() => fabIsOnscreen(page)).toBe(true);

    // Sin foco, la misma acción sí la oculta: la inmovilidad de arriba es por el foco.
    await page.getByRole("textbox", { name: "Buscar cliente, número o importe" }).blur();
    await scrollDownUntilHidden(page);

    // Oculta + foco: subir tampoco la trae.
    await page.getByRole("textbox", { name: "Buscar cliente, número o importe" }).focus();
    await scrollScreenBy(page, -60);
    await settle(page, 36);
    await scrollScreenBy(page, -60);
    await expect(slot(page)).toHaveAttribute("data-tabbar", "hidden");

    expect(hits, `pedidos a Supabase en demo:\n${hits.join("\n")}`).toEqual([]);
  });
});

test.describe("mobile (salto único)", () => {
  // Si dentro del bloqueo posterior a ocultar (320 ms) el scroll llega arriba de todo en un salto único (sin más
  // eventos después), la barra tiene que volver igual: arriba de todo manda también durante el bloqueo.
  test("subir hasta arriba de todo dentro del bloqueo de 320 ms deja la barra visible", async ({ page }) => {
    const hits = await installGuard(page);
    await seedDemoHousehold(page);
    await inflateTransactions(page);
    await page.goto("/transactions");
    await scrollDownUntilHidden(page);
    await scrollScreenBy(page, -2000);
    await expect(slot(page)).toHaveAttribute("data-tabbar", "visible", { timeout: 3_000 });
    expect(hits, `pedidos a Supabase en demo:\n${hits.join("\n")}`).toEqual([]);
  });
});

test.describe("desktop (1440)", () => {
  test.use({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false });

  test("la barra no aplica: el slot no se oculta aunque se scrollee", async ({ page }) => {
    const hits = await installGuard(page);
    await seedDemoHousehold(page);
    await inflateTransactions(page);
    await page.goto("/transactions");
    // En desktop el slot del tab bar no se muestra (`lg:hidden`) y el hook no escucha: nunca pasa a hidden.
    await expect(slot(page)).toHaveCount(1);
    await expect(slot(page)).toBeHidden();
    for (let i = 0; i < 6; i++) {
      await scrollScreenBy(page, 300).catch(() => undefined);
      await settle(page, 6);
    }
    await expect(slot(page)).toHaveAttribute("data-tabbar", "visible");
    await expect(slot(page)).toBeHidden();
    // #115 — el header tampoco se oculta en desktop.
    await expect(headerSlot(page)).toHaveAttribute("data-header", "visible");
    await expect(page.locator("[data-header] header")).toBeVisible();

    expect(hits, `pedidos a Supabase en demo:\n${hits.join("\n")}`).toEqual([]);
  });
});
