import type { AbstractIntlMessages } from "next-intl";

/**
 * PERF-04 — mensajes de i18n por segmento de ruta.
 *
 * Antes, `IntlBoundary` mandaba el catálogo entero (~97 KB en el HTML de
 * cada carga dura) aunque la pantalla usara una fracción. Ahora cada
 * segmento declara los namespaces (o sub-rutas) que sus componentes usan y
 * solo viajan esos. Cada segmento lista **solo lo que agrega** sobre sus
 * ancestros (`SEGMENT_PARENT`): lo repetido se serializaría dos veces.
 *
 * Las rutas son namespaces enteros (`"capture"`) o sub-rutas con punto
 * (`"onboarding.complete"`) para no arrastrar un namespace grande por una o
 * dos claves.
 *
 * Quien valida el mapa es `__tests__/segment-messages.test.ts`: falla si un
 * componente del cierre de imports de un segmento usa una clave que el
 * segmento (o sus ancestros) no provee. Cuando un segmento empieza a usar un
 * namespace nuevo, el test lo dice; agregar una string a un namespace que ya
 * está en el mapa no exige tocar nada.
 */
export const SEGMENT_MESSAGES = {
  // Shell común de todas las rutas (`Providers` y su cierre) más las páginas
  // fuera de `(app)` y `onboarding`. Las sub-rutas evitan arrastrar un
  // namespace grande por una o dos claves.
  root: [
    "app",
    "common",
    "nav",
    "ds",
    "pwa",
    "pinKeypad",
    "errorPage",
    "notFoundPage",
    "reference",
    "capture",
    "accounts",
    "offlinePage",
    "landingPage",
    "publicAboutPage",
    "privacyNotice",
    "familyPage",
    "splitPage",
    "aboutPage.versionLine",
    "accountsPage.reconcile",
    // Aviso de movimiento generado por una factura: lo usa la edición de movimientos, fuera de `(app)`.
    "invoicing.errors.generatedLockedEdit",
    "invoicing.errors.generatedLockedOff",
    "invoicing.errors.generatedTransactionLocked",
    "invoicing.errors.openInvoice",
    "currenciesPage.keypadCancel",
    "currenciesPage.keypadDone",
    "dataPage.purge.steps",
    "movements.editFlow",
    "transactions.detail.investingManagedElsewhere",
    "transactions.detail.viewInInvestments",
    "transactions.edit",
    "onboarding.complete",
    "onboarding.pending",
    "settingsPage.installGuide",
    "recurringPage.autoPosted",
    "recurringPage.autoPostedMany",
    "recurringPage.undo",
    // #096 — franja y login de dev del modo TEST (raíz y `/onboarding`).
    "testMode",
  ],
  onboarding: [
    "onboarding",
    "profilePage",
    "morePage.budgets",
    "morePage.family",
    "morePage.goals",
    "morePage.languageNames",
    "morePage.languageSheetTitle",
    "settingsPage.dateFormat",
    "settingsPage.dateFormatHint",
    "settingsPage.dateFormatOptions",
    "settingsPage.decimalSeparator",
    "settingsPage.decimalSeparatorHint",
    "settingsPage.decimalSeparatorOptions",
  ],
  // #075: Facturación de pantalla completa (`/invoices/new`, `/invoices/[id]/edit`) vive fuera de
  // `(app)`. Con su propio segmento, estos textos ya no viajan en el HTML de cada página.
  invoices: ["invoicing.errors", "invoicing.form", "invoicing.legNote"],
  // Todo `(app)` comparte un solo mapa (namespaces enteros): bajar `/` exige un
  // provider por carpeta (fase 2 de #040, pendiente de decisión).
  app: [
    "aboutPage", "accountsPage", "activityPage", "adminPage", "allocationPage",
    "analyticsPage", "anomaliesPage", "assetClassLabels", "assetClassesPage",
    "balanceProjectionPage", "budgetsPage", "calendarAnalyticsPage",
    "cardCyclePage", "cardInstallmentsPage", "categoriesAnalyticsPage",
    "categorizationRulesPage", "categoryTemplate", "changelogPage",
    "comparePage", "conflictsPage", "currenciesPage", "currencyExposurePage",
    "dataPage", "debtDetailPage", "debtPayment", "debtsPage", "exportPage",
    "exportReportsPage", "faqPage", "futureIncomePage", "goalsPage", "home",
    "householdSwitcher", "importCsvPage", "inflationPage", "insightsPage",
    "instrumentDetailPage", "instrumentsListPage", "investmentsPage",
    "invoicing.errors", "invoicing.legNote", "invoicing.form.missing", "invoicing.form.percent",
    "invoicing.form.rows.today", "invoicing.form.rows.yesterday", "invoicing.form.rows.todayDate", "invoicing.form.rows.yesterdayDate",
    "invoicing.form.rows.otherDate", "invoicing.form.rows.otherDateTitle", "invoicing.form.rows.dateSheetTitle",
    "invoicing.form.rows.prevMonth", "invoicing.form.rows.nextMonth",
    "invoicing.list", "invoicing.detail", "invoicing.collectSheet", "invoicing.conflict", "invoicing.pay", "invoicing.history",
    "invoicing.incomeCategoryName", "invoicing.taxLiabilityName", "invoicing.partnerLiabilityName",
    "merchantsAnalyticsPage", "modulesPage", "moneyFlowPage", "morePage",
    "movements", "netWorthAnalyticsPage", "netWorthSources", "newInstrumentPage", "newTradePage",
    "notificationsPage", "performancePage", "permissionsPage",
    "positionsTablePage", "profilePage", "rebalancePage",
    "recurringCalendarPage", "recurringPage", "search", "securityPage",
    "settingsPage", "settlePage", "syncDiagnosticsPage", "tagsPayeesPage",
    "transactions", "trendsPage", "walletShortcutPage", "weeklySummaryPage", "wrappedPage",
  ],
} as const satisfies Record<string, readonly string[]>;

export type MessageSegment = keyof typeof SEGMENT_MESSAGES;

/** Ancestro de cada segmento: el provider hijo se fusiona con el del padre. */
export const SEGMENT_PARENT: Record<MessageSegment, MessageSegment | null> = {
  root: null,
  onboarding: "root",
  app: "root",
  invoices: "root",
};

type MessageTree = AbstractIntlMessages;

function isTree(value: unknown): value is MessageTree {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Deep-pick puro: copia solo las rutas pedidas (`"a"` o `"a.b.c"`). Una ruta
 * inexistente se ignora — la valida el test, no el runtime. No muta la entrada.
 */
export function pickMessages(
  messages: MessageTree,
  paths: readonly string[],
): MessageTree {
  const out: MessageTree = {};
  for (const path of paths) {
    const parts = path.split(".");
    let src: MessageTree | string | undefined = messages;
    for (const part of parts) {
      src = typeof src === "object" ? src[part] : undefined;
      if (src === undefined) break;
    }
    if (src === undefined) continue;

    let dst = out;
    for (const part of parts.slice(0, -1)) {
      const next = dst[part];
      if (isTree(next)) {
        dst = next;
      } else {
        const created: MessageTree = {};
        dst[part] = created;
        dst = created;
      }
    }
    const last = parts[parts.length - 1] as string;
    const existing = dst[last];
    dst[last] =
      isTree(existing) && isTree(src)
        ? mergeMessages(existing, src)
        : structuredClone(src);
  }
  return out;
}

/**
 * Deep-merge puro: gana el hijo en las hojas, los árboles se combinan. No
 * muta ninguna de las dos entradas. `NextIntlClientProvider` anidado
 * REEMPLAZA los mensajes del padre en vez de fusionarlos, así que el
 * provider de segmento tiene que fusionar a mano.
 */
export function mergeMessages(
  parent: MessageTree,
  child: MessageTree,
): MessageTree {
  const out: MessageTree = { ...parent };
  for (const [key, value] of Object.entries(child)) {
    const current = out[key];
    out[key] =
      isTree(current) && isTree(value)
        ? mergeMessages(current, value)
        : structuredClone(value);
  }
  return out;
}
