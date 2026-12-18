import { DEMO_STORE_PREFIX } from "../demo/demo-store";
import { invalidateDemoDbFlag, refreshDemoDbFlag } from "../demo/demo-session";
import { rateFromInteger } from "../fx/rate";
import { accountsRepo } from "../repos/accounts-repo";
import { categoriesRepo } from "../repos/categories-repo";
import { householdsRepo } from "../repos/households-repo";
import { nowIso } from "../repos/ids";
import { payeesRepo } from "../repos/payees-repo";
import { transactionsRepo } from "../repos/transactions-repo";
import { DEMO_USER_ID as USER_ID } from "../demo-user";
import { BASIC_CATEGORY_TEMPLATE as BASIC_TEMPLATE, COMPLETE_CATEGORY_TEMPLATE } from "../reference/category-templates";
import { withoutOutbox } from "../offline/outbox";
import type { CategoryRow, PayeeRow } from "../db/schema";

const PAYEES: Array<{ name: string; category: string }> = [
  { name: "Disco", category: "Supermercado" },
  { name: "Tienda Inglesa", category: "Supermercado" },
  { name: "Pedidos Ya", category: "Restaurantes" },
  { name: "McDonald's", category: "Restaurantes" },
  { name: "ANCAP", category: "Transporte" },
  { name: "STM", category: "Transporte" },
  { name: "UTE", category: "Vivienda" },
  { name: "OSE", category: "Vivienda" },
  { name: "Farmashop", category: "Salud" },
  { name: "Netflix", category: "Entretenimiento" },
  { name: "Cinemark", category: "Entretenimiento" },
];

function daysAgoIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString();
}

function pick<T>(items: readonly T[]): T {
  const item = items[Math.floor(Math.random() * items.length)];
  if (item === undefined) throw new Error("pick() sobre un array vacío");
  return item;
}

/**
 * Household de demo — cuentas, categorías y ~40 movimientos verosímiles.
 * Permite construir y mirar los Bloques B/D/E antes de que exista el
 * Bloque A (onboarding). Nunca se llama en producción con datos reales.
 */
export async function seedDemoHousehold(): Promise<{ householdId: string }> {
  // B15 — el demo no debe intentar sincronizar nunca: `USER_ID` es un uuid
  // fijo que ninguna policy de RLS reconoce, así que cualquier enqueue acá
  // se quedaría en el outbox para siempre.
  const seeded = await withoutOutbox(async () => {
    const household = await householdsRepo.create({
      name: "Mi hogar",
      baseCurrency: "UYU",
      baseCountry: "UY",
      periodStartDay: 1,
      weekStart: 1,
      enabledModules: [],
      settings: {},
      createdBy: USER_ID,
    });

    await householdsRepo.setCurrentHouseholdId(household.id);
    await householdsRepo.addMember({
      householdId: household.id,
      profileId: USER_ID,
      role: "owner",
      displayName: "Vos",
      color: "var(--primary-fill)",
      icon: "user",
      joinedAt: nowIso(),
    });

    const categories = await categoriesRepo.bulkCreate(
      BASIC_TEMPLATE.map((c, i) => ({
        householdId: household.id,
        parentId: null,
        name: c.name,
        i18nKey: c.i18nKey,
        icon: c.icon,
        color: c.color,
        kind: c.kind,
        nature: "variable" as const,
        isSystem: true,
        sortOrder: i,
        visibility: "household" as const,
        ownerId: null,
        createdBy: USER_ID,
      }))
    );

    // Subcategorías: el demo reusa las hijas de la plantilla "Completa" para
    // los padres que ya existen en la básica (supermercado, transporte, salud),
    // así comparten las claves `reference.category.*` ya traducidas es/en/pt y
    // no hay una segunda lista que mantener. Segunda pasada porque las hijas
    // necesitan el id real del padre.
    const childInputs = COMPLETE_CATEGORY_TEMPLATE.flatMap((parentTemplate) => {
      const parent = categories.find((c) => c.i18nKey === parentTemplate.i18nKey);
      if (!parent) return [];
      return (parentTemplate.children ?? []).map((c, i) => ({
        householdId: household.id,
        parentId: parent.id,
        name: c.name,
        i18nKey: c.i18nKey,
        icon: c.icon,
        color: c.color,
        kind: c.kind,
        nature: "variable" as const,
        isSystem: true,
        sortOrder: i,
        visibility: "household" as const,
        ownerId: null,
        createdBy: USER_ID,
      }));
    });
    const childCategories = await categoriesRepo.bulkCreate(childInputs);
    const childrenByParentId = new Map<string, CategoryRow[]>();
    for (const child of childCategories) {
      if (child.parentId === null) continue;
      childrenByParentId.set(child.parentId, [...(childrenByParentId.get(child.parentId) ?? []), child]);
    }
    const categoryByName = new Map<string, CategoryRow>(categories.map((c) => [c.name, c]));

    const payeeByName = new Map<string, PayeeRow>();
    for (const p of PAYEES) {
      const row = await payeesRepo.create({
        householdId: household.id,
        name: p.name,
        defaultCategoryId: categoryByName.get(p.category)?.id ?? null,
        defaultAccountId: null,
        logoUrl: null,
        aliases: [],
      });
      payeeByName.set(p.name, row);
    }

    const cash = await accountsRepo.create({
      householdId: household.id,
      ownerId: USER_ID,
      name: "Efectivo",
      kind: "cash",
      institutionId: null,
      countryCode: "UY",
      currencyCode: "UYU",
      // $U 8.000. Los 34 gastos verosímiles de más abajo reparten ~$U 3.200
      // por cuenta entre las tres de liquidez, así que con el saldo inicial
      // anterior ($U 800) esta cuenta quedaba en NEGATIVO apenas terminaba el
      // seed. No es cosmético: "Efectivo" es la cuenta por defecto de la
      // captura, y `CaptureFlow` bloquea el guardado con "Saldo insuficiente"
      // en cuentas de liquidez — o sea que quien entraba al demo, tocaba "+"
      // y tipeaba un monto, no podía guardar NADA. Justo el camino que la app
      // existe para hacer rápido.
      openingBalance: 800_000n,
      openingDate: daysAgoIso(60).slice(0, 10),
      creditLimit: null,
      statementDay: null,
      dueDay: null,
      interestRate: null,
      termMonths: null,
      includeInNetWorth: true,
      visibility: "household",
      color: null,
      icon: null,
      archivedAt: null,
      createdBy: USER_ID,
    });

    const savings = await accountsRepo.create({
      householdId: household.id,
      ownerId: USER_ID,
      name: "Itaú Caja de Ahorro",
      kind: "savings",
      institutionId: null,
      countryCode: "UY",
      currencyCode: "UYU",
      openingBalance: 2_500_000n,
      openingDate: daysAgoIso(60).slice(0, 10),
      creditLimit: null,
      statementDay: null,
      dueDay: null,
      interestRate: null,
      termMonths: null,
      includeInNetWorth: true,
      visibility: "household",
      color: null,
      icon: null,
      archivedAt: null,
      createdBy: USER_ID,
    });

    const checking = await accountsRepo.create({
      householdId: household.id,
      ownerId: USER_ID,
      name: "Brou Débito",
      kind: "checking",
      institutionId: null,
      countryCode: "UY",
      currencyCode: "UYU",
      openingBalance: 1_200_000n,
      openingDate: daysAgoIso(60).slice(0, 10),
      creditLimit: null,
      statementDay: null,
      dueDay: null,
      interestRate: null,
      termMonths: null,
      includeInNetWorth: true,
      visibility: "household",
      color: null,
      icon: null,
      archivedAt: null,
      createdBy: USER_ID,
    });

    const wallet = await accountsRepo.create({
      householdId: household.id,
      ownerId: USER_ID,
      // Mismo motivo que "Efectivo": $U 3.500 no aguantaba su tercio de los
      // 34 gastos sembrados y la cuenta terminaba en rojo.
      name: "Mercado Pago",
      kind: "wallet",
      institutionId: null,
      countryCode: "UY",
      currencyCode: "UYU",
      openingBalance: 900_000n,
      openingDate: daysAgoIso(60).slice(0, 10),
      creditLimit: null,
      statementDay: null,
      dueDay: null,
      interestRate: null,
      termMonths: null,
      includeInNetWorth: true,
      visibility: "household",
      color: null,
      icon: null,
      archivedAt: null,
      createdBy: USER_ID,
    });

    const usdWallet = await accountsRepo.create({
      householdId: household.id,
      ownerId: USER_ID,
      name: "Ahorros USD",
      kind: "wallet",
      institutionId: null,
      countryCode: "US",
      currencyCode: "USD",
      openingBalance: 50_000n,
      openingDate: daysAgoIso(60).slice(0, 10),
      creditLimit: null,
      statementDay: null,
      dueDay: null,
      interestRate: null,
      termMonths: null,
      includeInNetWorth: true,
      visibility: "household",
      color: null,
      icon: null,
      archivedAt: null,
      createdBy: USER_ID,
    });

    const expenseAccounts = [cash, checking, wallet];
    const expenseCategories = BASIC_TEMPLATE.filter((c) => c.kind === "expense").map(
      (c) => categoryByName.get(c.name)!
    );
    const salary = categoryByName.get("Sueldo")!;
    const supermarket = categoryByName.get("Supermercado")!;

    // ~40 gastos verosímiles en los últimos 60 días
    for (let i = 0; i < 34; i++) {
      const account = pick(expenseAccounts);
      // #132 — los primeros 12 van fijos al padre "Supermercado": desde que el
      // resto se reparte entre padre e hijas (#126), el padre quedaba con ~1-2
      // movimientos y salía del top-5 de frecuentes de la captura por azar.
      // Con 12 es el chip frecuente obvio del demo (lo toca
      // `e2e/expense-2-taps.spec.ts`).
      const fixedSupermarket = i < 12;
      const topLevel = fixedSupermarket ? supermarket : pick(expenseCategories);
      // Determinístico: el movimiento i va al padre o a una de sus hijas según
      // `i`, así cada subcategoría con padre elegido recibe movimientos y el
      // demo siempre muestra el padre con hijas en Categorías.
      const options = [topLevel, ...(childrenByParentId.get(topLevel.id) ?? [])];
      const category = fixedSupermarket ? supermarket : (options[i % options.length] ?? topLevel);
      const payee = PAYEES.find((p) => p.category === topLevel.name) ?? pick(PAYEES);
      const amountUyu = BigInt(200 + Math.floor(Math.random() * 180)) * 100n; // 200-380 pesos en centavos

      await transactionsRepo.create({
        householdId: household.id,
        createdBy: USER_ID,
        kind: "expense",
        occurredAt: daysAgoIso(Math.floor(Math.random() * 58)),
        accountId: account.id,
        counterAccountId: null,
        amount: amountUyu,
        currencyCode: "UYU",
        originalAmount: null,
        originalCurrency: null,
        originalRate: null,
        fxRate: rateFromInteger(1),
        fxSource: "identity",
        fxProvider: null,
        fxQuoteKind: null,
        fxResolvedAt: nowIso(),
        amountBase: amountUyu,
        counterAmount: null,
        counterCurrencyCode: null,
        counterFxRate: null,
        categoryId: category.id,
        payeeId: payeeByName.get(payee.name)?.id ?? null,
        note: null,
        attachments: [],
        location: null,
        status: "cleared",
        visibility: "household",
        recurringId: null,
        installmentGroupId: null,
        installmentNumber: null,
        installmentTotal: null,
        source: "manual",
      });
    }

    // sueldo del mes
    await transactionsRepo.create({
      householdId: household.id,
      createdBy: USER_ID,
      kind: "income",
      occurredAt: daysAgoIso(5),
      accountId: checking.id,
      counterAccountId: null,
      amount: 4_500_000n,
      currencyCode: "UYU",
      originalAmount: null,
      originalCurrency: null,
      originalRate: null,
      fxRate: rateFromInteger(1),
      fxSource: "identity",
      fxProvider: null,
      fxQuoteKind: null,
      fxResolvedAt: nowIso(),
      amountBase: 4_500_000n,
      counterAmount: null,
      counterCurrencyCode: null,
      counterFxRate: null,
      categoryId: salary.id,
      payeeId: null,
      note: null,
      attachments: [],
      location: null,
      status: "cleared",
      visibility: "household",
      recurringId: null,
      installmentGroupId: null,
      installmentNumber: null,
      installmentTotal: null,
      source: "manual",
    });

    // un gasto en USD, con FX ya resuelto — ejercita la conversión multi-moneda
    await transactionsRepo.create({
      householdId: household.id,
      createdBy: USER_ID,
      kind: "expense",
      occurredAt: daysAgoIso(3),
      accountId: usdWallet.id,
      counterAccountId: null,
      amount: 4_500n, // USD 45.00
      currencyCode: "USD",
      originalAmount: null,
      originalCurrency: null,
      originalRate: null,
      fxRate: rateFromInteger(40),
      fxSource: "api",
      fxProvider: "dolarapi",
      fxQuoteKind: "oficial",
      fxResolvedAt: nowIso(),
      amountBase: 180_000n, // 45 * 40 = 1800.00 UYU
      counterAmount: null,
      counterCurrencyCode: null,
      counterFxRate: null,
      categoryId: categoryByName.get("Entretenimiento")!.id,
      payeeId: null,
      note: "Suscripción anual",
      attachments: [],
      location: null,
      status: "cleared",
      visibility: "household",
      recurringId: null,
      installmentGroupId: null,
      installmentNumber: null,
      installmentTotal: null,
      source: "manual",
    });

    // un gasto en ARS SIN tipo de cambio — demuestra needs_fx (E8, D1 badge)
    await transactionsRepo.create({
      householdId: household.id,
      createdBy: USER_ID,
      kind: "expense",
      occurredAt: daysAgoIso(1),
      accountId: cash.id,
      counterAccountId: null,
      // La cuenta es en UYU, así que `amount`/`currency_code` van en UYU —
      // los pesos argentinos del ticket van en `original_*`. Antes esta fila
      // ponía los 3.500 ARS directamente en `amount` sobre una cuenta en
      // UYU: el defecto V9 de `CLAUDE.md`, que además restaba 3.500 del
      // saldo como si fueran pesos uruguayos. `amount` en 0 y `originalRate`
      // en `null` es exactamente lo que produce la captura cuando no hay
      // cotización — la fila demuestra ese estado, que es para lo que existe.
      amount: 0n,
      currencyCode: "UYU",
      originalAmount: 350_000n, // ARS 3.500,00
      originalCurrency: "ARS",
      originalRate: null,
      fxRate: null,
      fxSource: "pending",
      fxProvider: null,
      fxQuoteKind: null,
      fxResolvedAt: null,
      amountBase: null,
      counterAmount: null,
      counterCurrencyCode: null,
      counterFxRate: null,
      categoryId: categoryByName.get("Restaurantes")!.id,
      payeeId: null,
      note: "Cena en Buenos Aires",
      attachments: [],
      location: null,
      status: "cleared",
      visibility: "household",
      recurringId: null,
      installmentGroupId: null,
      installmentNumber: null,
      installmentTotal: null,
      source: "manual",
    });

    // una transferencia entre cuentas propias
    await transactionsRepo.create({
      householdId: household.id,
      createdBy: USER_ID,
      kind: "transfer",
      occurredAt: daysAgoIso(10),
      accountId: savings.id,
      counterAccountId: wallet.id,
      amount: 500_000n,
      currencyCode: "UYU",
      originalAmount: null,
      originalCurrency: null,
      originalRate: null,
      fxRate: rateFromInteger(1),
      fxSource: "identity",
      fxProvider: null,
      fxQuoteKind: null,
      fxResolvedAt: nowIso(),
      amountBase: 500_000n,
      counterAmount: null,
      counterCurrencyCode: null,
      counterFxRate: null,
      categoryId: null,
      payeeId: null,
      note: null,
      attachments: [],
      location: null,
      status: "cleared",
      visibility: "household",
      recurringId: null,
      installmentGroupId: null,
      installmentNumber: null,
      installmentTotal: null,
      source: "manual",
    });

    // #087 — un borrador que "entró solo" (atajo de iOS): el demo muestra la bandeja "Por revisar" y su badge. No cuenta en saldos hasta confirmarse.
    await transactionsRepo.create({
      householdId: household.id,
      createdBy: USER_ID,
      kind: "expense",
      occurredAt: daysAgoIso(0),
      accountId: checking.id,
      counterAccountId: null,
      amount: 32_000n,
      currencyCode: "UYU",
      originalAmount: null,
      originalCurrency: null,
      originalRate: null,
      fxRate: rateFromInteger(1),
      fxSource: "identity",
      fxProvider: null,
      fxQuoteKind: null,
      fxResolvedAt: nowIso(),
      amountBase: 32_000n,
      counterAmount: null,
      counterCurrencyCode: null,
      counterFxRate: null,
      categoryId: expenseCategories[0]!.id,
      payeeId: null,
      note: "Café",
      attachments: [],
      location: null,
      status: "draft",
      visibility: "household",
      recurringId: null,
      installmentGroupId: null,
      installmentNumber: null,
      installmentTotal: null,
      source: "shortcut",
    });

    return { householdId: household.id };
  });
  // #052 — recién ahora la base es "de demo": se marca para cortar la red.
  await refreshDemoDbFlag();
  return seeded;
}

/** Borra todo lo del household de demo (dev only) — útil para resetear /dev. */
export async function clearHousehold(householdId: string): Promise<void> {
  const { getDb } = await import("../db/client");
  const db = getDb();
  invalidateDemoDbFlag();
  await db.transaction(
    "rw",
    [db.households, db.householdMembers, db.accounts, db.categories, db.payees, db.transactions, db.invoices, db.invoicePartners, db.meta],
    async () => {
      await db.meta.filter((m) => m.key.startsWith(DEMO_STORE_PREFIX)).delete();
      await db.transactions.where("householdId").equals(householdId).delete();
      await db.accounts.where("householdId").equals(householdId).delete();
      await db.categories.where("householdId").equals(householdId).delete();
      await db.payees.where("householdId").equals(householdId).delete();
      await db.invoices.where("householdId").equals(householdId).delete();
      await db.invoicePartners.where("householdId").equals(householdId).delete();
      await db.householdMembers.where("householdId").equals(householdId).delete();
      await db.households.delete(householdId);
    }
  );
}
