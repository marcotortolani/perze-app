"use client";

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { useLocale, useTranslations } from "next-intl";
import { Button, IconButton, Skeleton } from "@/design-system";
import { numberLocaleForUiLocale, type Locale } from "@/i18n/formatting";
import { MorphButton, useHaptics } from "@/components/motion";
import { useModalWindow, type ModalDismissRef } from "@/components/modal";
import { ScreenShell } from "@/components/screen-shell";
import { showUndoToast } from "@/lib/undo-toast";
import { useCurrentHousehold } from "@/hooks/use-current-household";
import { useAccounts } from "@/hooks/use-accounts";
import { useCategories, useInvalidateCategories } from "@/hooks/use-categories";
import { useInvalidateAfterTransactionWrite, useTransactions } from "@/hooks/use-transactions";
import { useInvalidateTags, useTags } from "@/hooks/use-tags";
import { useInvalidateTransactionTags } from "@/hooks/use-transaction-tags";
import { usePayees } from "@/hooks/use-payees";
import { transactionsRepo } from "@/lib/repos/transactions-repo";
import { categoriesRepo } from "@/lib/repos/categories-repo";
import { tagsRepo } from "@/lib/repos/tags-repo";
import type { AccountRow, CategoryRow } from "@/lib/db/schema";
import { CaptureDraftProvider, useCaptureDraftStore, useCaptureDraftStoreApi, type CaptureKind } from "@/stores/capture-draft-store";
import { useCaptureRecencyStore } from "@/stores/capture-recency-store";
import { useEffectiveUserId } from "@/hooks/use-current-user";
import { draftFromSearchParams, isPreloadedDraft } from "./draft-from-search-params";
import { captureDismissPolicy } from "./capture-dismiss";
import { clearDiscardedDraft, peekDiscardedDraft, stashDiscardedDraft } from "./discarded-draft";
import { AccountPickerSheet } from "./AccountPickerSheet";
import { CurrencyPickerSheet } from "./CurrencyPickerSheet";
import { AmountStep, amountToExpression } from "./AmountStep";
import { buildIncomeDraftForShortfall } from "./insufficient-funds";
import { CategoryStep } from "./CategoryStep";
import { DetailsSheet } from "./DetailsSheet";
import { VoiceCaptureSheet } from "./VoiceCaptureSheet";
import { computeExpenseDebitAmount, computeTransferDebitAmount, hasNonZeroAmount, resolveAmountCurrency, saveDraftWithDetails } from "./save-transaction";
import { LIABILITY_ACCOUNT_KINDS, isSpendableAccount } from "@/lib/analytics/balances";
import { saveVoiceBatch, voiceBatchDraft, type VoiceBatchItem } from "./voice-batch";
import { transferBlockedByBalance } from "@/lib/analytics/transfer-guard";
import { useSuggestedFxRate } from "@/hooks/use-fx-rate";
import { buildNewCategoryInput } from "./create-category";
import { captureScopeFor } from "./card-rate-override";
import { recordCardOverrideAfterSave, undoCardOverrideAfterSave } from "./card-override-save";
import { useFrequentCategories } from "./use-frequent-categories";
import { dedupeCategoriesByIdentity } from "@/lib/analytics/category-usage";
import { lastUsedAccount } from "@/lib/analytics/account-usage";
import { voiceCurrencyMatches } from "@/lib/reference/account-pickers";
import { destinationPickerAccounts, resolveTransferDefaults, sourcePickerAccounts } from "@/lib/analytics/transfer-suggestion";
import { currencyAfterAccountChange, currencyForAccount } from "./account-currency";
import { useFrequentTags } from "./use-frequent-tags";
import { useFrequentPayees } from "./use-frequent-payees";
import { usePwaStore } from "@/stores/pwa-store";
import { useSaveGuard } from "./use-save-guard";
import { buildSavedToast } from "./saved-toast";
import { money } from "@/lib/money";
import { useCategoryLabel } from "@/hooks/use-category-label";

type Step = "amount" | "category";
type SheetKind = "none" | "account" | "counterAccount" | "currency" | "details" | "voice";

/** Resultado que `onClose` reporta — necesario para la máquina de estados
 *  del primer movimiento (`src/lib/onboarding/first-tx-machine.ts`), que
 *  necesita distinguir "guardó y cerró" de "cerró sin guardar nada". */
export type CaptureCloseResult = { saved: true; kind: CaptureKind } | { saved: false };

export interface CaptureFlowProps {
  onClose?: ((result: CaptureCloseResult) => void) | undefined;
  /**
   * #129 — solo dentro de la ventana de `Modal` en desktop. El flujo
   * reemplaza `.current` por la política de cierre de la captura: el click
   * afuera nunca cierra; Esc o la X descartan el borrador con "Deshacer".
   */
  dismissRef?: ModalDismissRef | undefined;
}

/**
 * Bloque C completo: C1 (monto), C2 (categoría, fallback), C3 (detalles),
 * C6 (transferencia), C7 (guardado + deshacer), C8 (ráfaga), C9 (voz).
 * C4 (moneda distinta a la de la cuenta) y C10 (foto) quedan fuera de
 * este paso — ver `save-transaction.ts` y el botón de cámara.
 *
 * Invariante duro: guardar no puede fallar. El guardado es local
 * (Dexie); la red es un detalle de otra capa.
 *
 * El prefill de query params (share target, "pagar tarjeta", kind
 * sugerido desde onboarding) se resuelve ACÁ, antes de crear el store del
 * draft — nunca escrito encima de un store ya montado (ver el comentario
 * de `CaptureDraftProvider`).
 */
export function CaptureFlow({ onClose, dismissRef }: CaptureFlowProps) {
  const searchParams = useSearchParams();
  const [initialDraft] = useState(() => draftFromSearchParams(searchParams));
  const preloaded = isPreloadedDraft(initialDraft);
  return (
    <CaptureDraftProvider initial={initialDraft}>
      <CaptureFlowInner onClose={onClose} dismissRef={dismissRef} preloaded={preloaded} />
    </CaptureDraftProvider>
  );
}

function CaptureFlowInner({ onClose, dismissRef, preloaded }: CaptureFlowProps & { preloaded: boolean }) {
  const t = useTranslations();
  const router = useRouter();
  const inWindow = useModalWindow();
  const locale = useLocale() as Locale;
  const { data: household } = useCurrentHousehold();
  // `useEffectiveUserId` y no `useCurrentUserId`: el gate de más abajo
  // (`if (!household || !userId)`) deja la captura en "Cargando…" para
  // siempre cuando no hay sesión de Supabase — el caso del modo demo, que
  // nunca crea una. O sea que en demo no se podía cargar un gasto, que es
  // LA métrica del producto. Es el caso exacto que documenta
  // `use-current-user.ts`: sustituye por `DEMO_USER_ID` solo cuando el
  // tri-estado ya confirmó que no hay sesión, así que no reabre el bug B3
  // de escrituras con `created_by` inventado.
  const userId = useEffectiveUserId();
  const { data: accounts = [] } = useAccounts(household?.id);
  const { data: categories = [] } = useCategories(household?.id);
  const categoryLabel = useCategoryLabel();
  const { data: transactions } = useTransactions(household?.id);
  const { data: tags = [] } = useTags(household?.id);
  const { data: payees = [] } = usePayees(household?.id);
  const invalidateTransactions = useInvalidateAfterTransactionWrite(household?.id);
  const queryClient = useQueryClient();
  const invalidateCategories = useInvalidateCategories(household?.id);
  const invalidateTags = useInvalidateTags(household?.id);
  const invalidateTransactionTags = useInvalidateTransactionTags();
  const frequentTags = useFrequentTags(tags, (transactions ?? []).map((tx) => tx.id));
  const frequentPayees = useFrequentPayees(payees, transactions);
  // Capturado una vez al montar, no en cada render: `useFrequentCategories`
  // compara por `now.getTime()`, así que un `Date` estable evita
  // recalcular el ranking en cada tecla del keypad.
  const [now] = useState(() => new Date());

  const draft = useCaptureDraftStore((s) => s.draft);
  const setField = useCaptureDraftStore((s) => s.setField);
  const setKind = useCaptureDraftStore((s) => s.setKind);
  const appendToAmount = useCaptureDraftStore((s) => s.appendToAmount);
  const backspaceAmount = useCaptureDraftStore((s) => s.backspaceAmount);
  const clearAmount = useCaptureDraftStore((s) => s.clearAmount);
  const resetForBurst = useCaptureDraftStore((s) => s.resetForBurst);
  const recordSave = useCaptureRecencyStore((s) => s.recordSave);
  const reset = useCaptureDraftStore((s) => s.reset);
  const parked = useCaptureDraftStore((s) => s.parked);
  const parkDraft = useCaptureDraftStore((s) => s.parkDraft);
  const resumeParked = useCaptureDraftStore((s) => s.resumeParked);
  const haptic = useHaptics();
  // #031 — sube con cada chip de categoría rechazado por saldo insuficiente.
  const [fundsPulse, setFundsPulse] = useState(0);
  const draftStoreApi = useCaptureDraftStoreApi();

  const [step, setStep] = useState<Step>("amount");
  const [sheet, setSheet] = useState<SheetKind>("none");
  // `null` hasta el primer guardado exitoso de este montaje — le da a
  // `handleCancel` (que también dispara en modo ráfaga: guardar ×3 y
  // después ✕) forma de reportar "sí se guardó algo" en vez de "cancelado".
  const lastSavedKind = useRef<CaptureKind | null>(null);

  // `modal.tsx` ya documenta que Next reutiliza a veces el mismo fiber de
  // `Modal` entre una apertura de la ruta interceptada y la siguiente —
  // cerrar y volver a tocar el "+" no siempre desmonta/remonta de verdad.
  // Sin este efecto, `step`/`sheet` (estado local, no del draft) quedaban
  // vivos de la visita anterior: volver a entrar a `/add` después de elegir
  // una categoría desde "Otras" mostraba otra vez la grilla en vez del
  // keypad. Atado a `pathname`, no a `[]`, por el mismo motivo que ahí.
  const pathname = usePathname();
  useEffect(() => {
    // Sincronización genuina con `pathname`, no derivable del render — mismo
    // criterio que el reset de `Modal` (`components/modal.tsx`): es justo
    // la reapertura de esta ruta (mismo fiber o no) la que hay que
    // resetear, y eso solo se sabe DESPUÉS de que `pathname` cambió.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStep("amount");
    setSheet("none");
  }, [pathname]);

  // #129 — "Deshacer" del toast de descarte reabre `/add` con el borrador
  // restaurado. Se aplica acá y no al montar: con `<Activity>` el flujo se
  // remonta al OCULTAR la ruta (ver `Modal`), antes de que nadie pida deshacer,
  // y lo que sí se repite en cada apertura es este efecto atado a `pathname`.
  const replaceDraft = useCaptureDraftStore((s) => s.replaceDraft);
  useEffect(() => {
    const restored = peekDiscardedDraft();
    if (!restored) return;
    replaceDraft(restored);
  }, [pathname, replaceDraft]);

  // Cuenta por defecto: la del último movimiento CARGADO (`createdAt`, no
  // `occurredAt`) — `lastUsedAccount()` (`lib/analytics/account-usage.ts`),
  // cayendo a la primera cuenta ACTIVA por `sortOrder` si esa cuenta ya no
  // existe, está archivada, o todavía no hay ningún movimiento. Antes esto
  // leía `transactions[0]` (ordenada por `occurredAt` desc), así que cargar
  // un gasto con fecha atrasada dejaba a esa cuenta fuera del `[0]` y el
  // default "saltaba" a otra sin que el usuario hubiera cambiado nada; y el
  // fallback era `accounts[0]` sin ningún criterio, ni siquiera `sortOrder`,
  // pudiendo caer en una cuenta archivada. Se resuelve derivado, nunca
  // escribiendo al store durante el render: si el usuario no eligió
  // ninguna, `doSave` cae a esta misma cuenta por default sin necesidad de
  // persistirla antes de guardar. En una transferencia este fallback
  // derivado tampoco se aplica (antes `accounts[0]` quedaba de "origen"
  // sin que el usuario lo tocara); el origen se prellena aparte, más
  // abajo, escribiéndolo al borrador para que se vea y se pueda editar.
  // Regla de #035: el origen se prellena con la última cuenta usada y el
  // destino con la sugerida, EXCEPTO en los flujos precargados ("pagar
  // tarjeta" y otros que ya traen destino o monto), donde el origen queda
  // vacío: de qué cuenta sale la plata sigue siendo decisión del usuario.
  const defaultAccount = lastUsedAccount(accounts, transactions ?? []);
  // Mismo filtro que `AccountPickerSheet`: activas y gastables.
  const voiceAccounts = accounts.filter((a) => a.archivedAt === null && isSpendableAccount(a));
  const account = accounts.find((a) => a.id === draft.accountId) ?? (draft.kind === "transfer" ? undefined : defaultAccount);
  const counterAccount = accounts.find((a) => a.id === draft.counterAccountId);
  // Mismo hook que usa `AmountStep` para el `FxEditor` — mismo `queryKey`,
  // TanStack Query lo cachea entre los dos, no duplica el pedido de red.
  // Se necesita acá para el gate de saldo insuficiente, independiente de
  // que `AmountStep` lo use para su propia vista previa.
  const suggestedRate = useSuggestedFxRate(household?.id, account?.currencyCode, counterAccount?.currencyCode, { date: draft.occurredAt.slice(0, 10) });

  // Moneda por defecto: la última con la que se cargó un gasto/ingreso en
  // ESTA cuenta (`currencyForAccount`, por `createdAt`), no el `[0]` global
  // ordenado por `occurredAt` — con una cuenta en USD y otra en UYU, la
  // moneda "saltaba" según cuál fuera el último movimiento de cualquiera.
  // Acá sí hay que escribir al store una vez resueltos los datos, porque
  // `""` es ambiguo: significa tanto "todavía no se tocó" como "elegí la
  // misma moneda de la cuenta". Se aplica una sola vez por montaje (el
  // remontaje por apertura lo hace `Modal`) y solo si difiere de la moneda
  // de la cuenta — si coinciden, `""` ya resuelve lo mismo.
  const appliedDefaultCurrencyRef = useRef(false);
  // "Tocada a mano" es estado de UI de esta captura, no del borrador: un
  // prefill (share target, "pagar tarjeta", voz) o la elección en
  // `CurrencyPickerSheet` la marcan; cambiar de cuenta ya no la pisa.
  const currencyTouchedRef = useRef(false);
  useEffect(() => {
    if (appliedDefaultCurrencyRef.current || draft.kind === "transfer") return;
    // Hay que esperar a las dos queries: sin cuentas no hay contra qué
    // comparar, y sin movimientos el default sería siempre `""`.
    if (transactions === undefined || accounts.length === 0 || !account) return;
    appliedDefaultCurrencyRef.current = true;
    if (draft.currency) {
      currencyTouchedRef.current = true;
      return;
    }
    const remembered = currencyForAccount(account, transactions);
    if (remembered) setField("currency", remembered);
  }, [transactions, accounts.length, account, draft.currency, draft.kind, setField]);

  // Transferencia: origen y destino sugeridos. A diferencia del gasto, acá
  // el default NO se deriva en el render sino que se escribe al borrador
  // cuando llegan los movimientos: `doSave` y `AmountStep` leen
  // `draft.accountId`/`counterAccountId`, y así el usuario los puede editar
  // como cualquier otra elección. No bloquea el primer render (la captura
  // abre igual, la sugerencia aparece al llegar el historial).
  //  - Origen: la última cuenta usada, solo si todavía no hay ninguna y el
  //    flujo no vino precargado (ver `resolveTransferOrigin`).
  //  - Destino: `suggestTransferDestination` (par más frecuente desde el
  //    origen → última transferencia → vacío). Se recalcula al cambiar el
  //    origen únicamente mientras el destino sea el sugerido (o esté vacío):
  //    uno elegido a mano, o precargado (p. ej. "pagar tarjeta"), no se pisa.
  const counterSuggestedRef = useRef<string | null>(null);
  useEffect(() => {
    if (draft.kind !== "transfer" || transactions === undefined || accounts.length === 0) return;
    const patch = resolveTransferDefaults({
      accounts,
      transactions,
      accountId: draft.accountId,
      counterAccountId: draft.counterAccountId,
      suggestedCounterId: counterSuggestedRef.current,
      preloaded,
    });
    if (!patch) return;
    if ("accountId" in patch) {
      setField("accountId", patch.accountId);
      return;
    }
    counterSuggestedRef.current = patch.counterAccountId;
    setField("counterAccountId", patch.counterAccountId);
    setField("counterFxRateOverride", null);
  }, [draft.kind, draft.accountId, draft.counterAccountId, accounts, transactions, preloaded, setField]);

  // Único camino para cambiar la cuenta de origen (selector principal y
  // `DetailsSheet`). Antes `DetailsSheet` hacía `setField("accountId")`
  // directo y dejaba vivo un `captureFxRateOverride` de otro par.
  const handleSelectAccount = (selected: AccountRow) => {
    setField("accountId", selected.id);
    setField("counterFxRateOverride", null);
    // Cambiar de cuenta cambia el par de la conversión de captura, así que
    // un rate tocado a mano deja de aplicar.
    setField("captureFxRateOverride", null);
    setField("captureRateScope", "card");
    // Un origen recién elegido en una transferencia precargada (p. ej.
    // "pagar tarjeta") vuelve a interpretar el monto en SU moneda, no
    // en la que traía el prefill — evita una doble conversión que
    // nadie ve (captura→origen silenciosa más origen→destino ajustable).
    if (draft.kind === "transfer") {
      setField("currency", "");
      return;
    }
    setField(
      "currency",
      currencyAfterAccountChange({ touchedByHand: currencyTouchedRef.current, current: draft.currency, account: selected, transactions: transactions ?? [] })
    );
  };

  // La OTRA conversión (`CLAUDE.md` § "son dos conversiones, no una"): de
  // la moneda en que se tipeó a la de la cuenta. Solo existe cuando el
  // usuario eligió una moneda distinta a la de su cuenta — pagar 4.200 UYU
  // con la tarjeta en USD. Mismo `queryKey` que el de `AmountStep`, así que
  // TanStack Query no duplica el pedido.
  const capturedCurrency = resolveAmountCurrency(draft, account, counterAccount);
  const captureRate = useSuggestedFxRate(household?.id, capturedCurrency, account?.currencyCode, {
    date: draft.occurredAt.slice(0, 10),
    scope: captureScopeFor(account, draft),
  });

  const categoryKind = draft.kind === "income" ? "income" : "expense";
  const sameKindCategories = dedupeCategoriesByIdentity(categories.filter((c) => c.kind === categoryKind), transactions ?? []);
  const frequentCategories = useFrequentCategories(categories, transactions, categoryKind, now, 5);

  const handleCreateCategory = async (name: string) => {
    if (!household || !userId) throw new Error("no household o sin sesión");
    const created = await categoriesRepo.create(
      buildNewCategoryInput({ householdId: household.id, name, kind: categoryKind, createdBy: userId, existing: sameKindCategories })
    );
    invalidateCategories();
    return created;
  };

  const handleCreateTag = async (name: string) => {
    if (!household) throw new Error("sin household");
    const created = await tagsRepo.create(household.id, name);
    invalidateTags();
    return created;
  };

  const handleAmountKey = (key: string) => {
    if (key === "clear") clearAmount();
    else if (key === "backspace") backspaceAmount();
    else appendToAmount(key === "," ? "," : key);
  };

  // Saldo insuficiente en un gasto: solo bloquea en cuentas de liquidez
  // real (caja de ahorro, billetera, crypto, etc.) — una tarjeta de
  // crédito o un préstamo (`LIABILITY_ACCOUNT_KINDS`) puede ir en negativo
  // por diseño, así que ahí nunca se bloquea.
  const expenseInsufficientFunds = () => {
    if (draft.kind !== "expense" || !account || LIABILITY_ACCOUNT_KINDS.has(account.kind)) return false;
    const debit = computeExpenseDebitAmount(draft, account, captureRate.data?.rate ?? null, numberLocaleForUiLocale(locale));
    return debit !== null && debit > account.currentBalance;
  };

  const canSave = () => {
    if (!household || !account || !userId) return false;
    // Elegir la categoría primero y dejar el monto en 0 no debería poder
    // guardar — un movimiento en $0 no significa nada.
    if (!hasNonZeroAmount(draft.amountExpression, resolveAmountCurrency(draft, account, counterAccount), numberLocaleForUiLocale(locale))) return false;
    if (draft.kind === "transfer") {
      if (!counterAccount) return false;
      // Saldo insuficiente: una cuenta de liquidez no puede quedar en
      // negativo por una transferencia. Un origen pasivo (préstamo,
      // tarjeta) sí puede: ver `transferBlockedByBalance`.
      const debit = computeTransferDebitAmount(draft, account, counterAccount, suggestedRate.data?.rate ?? null, numberLocaleForUiLocale(locale));
      if (transferBlockedByBalance(account, debit)) return false;
      return true;
    }
    if (expenseInsufficientFunds()) return false;
    return !!draft.categoryId;
  };

  const doSave = async () => {
    // B3 — nunca escribir con un uid que no sea real: `undefined` (todavía
    // cargando) y `null` (sin sesión) bloquean el guardado igual. Distinto
    // del PIN pre-auth (CLAUDE.md): esto es la sesión de Supabase, no el
    // bloqueo local — sin ella, la escritura jamás va a pasar RLS.
    if (!household || !account || !userId) return;
    // Se lee `getState()` en vez del `draft` reactivo de este closure: si
    // esta función corre justo después de un `setField` (p. ej. el chip de
    // categoría frecuente), el closure todavía tendría el valor viejo.
    const latestDraft = draftStoreApi.getState().draft;
    const latestAccount = accounts.find((a) => a.id === latestDraft.accountId) ?? account;
    const latestCounterAccount = accounts.find((a) => a.id === latestDraft.counterAccountId);

    const { transaction: tx, resolvedCaptureRate } = await saveDraftWithDetails({
      draft: latestDraft,
      household,
      userId,
      account: latestAccount,
      counterAccount: latestCounterAccount,
      numberLocale: numberLocaleForUiLocale(locale),
    });
    // #018 — la tasa ajustada con una tarjeta queda para el hogar ese día.
    const cardOverrideId = await recordCardOverrideAfterSave({ draft: latestDraft, account: latestAccount, householdId: household.id, userId, resolvedCaptureRate });
    if (cardOverrideId) void queryClient.invalidateQueries({ queryKey: ["fx-suggested-rate"] });
    invalidateTransactions();
    if (latestDraft.tagIds.length > 0) invalidateTransactionTags();
    // B14 — habilita los 60s de edición sin PIN sobre este movimiento puntual.
    recordSave(tx.id);
    lastSavedKind.current = latestDraft.kind;
    // Alimenta la segunda oferta de instalar la PWA (`PwaInstallOffer`): solo cuentan los gastos.
    if (latestDraft.kind === "expense") usePwaStore.getState().recordExpenseSaved();

    // El toast vive en el `<Toaster>` global (providers.tsx), no en este
    // componente: tiene que sobrevivir a que `CaptureFlow` se desmonte al
    // volver a la lista (C7 — "la card vuela, aparece el toast con Deshacer").
    // C11a: el copy distingue needs_fx (rate por resolver) de estar
    // offline al guardar (el mismo movimiento, otra razón) — son dos
    // problemas distintos y el usuario necesita saber cuál es.
    const offline = typeof navigator !== "undefined" && !navigator.onLine;
    // El resumen muestra lo que el usuario tipeó (moneda capturada si difiere
    // de la de la cuenta), no el monto ya convertido a la cuenta.
    const shownAmount = tx.originalAmount !== null && tx.originalCurrency !== null ? money(tx.originalAmount, tx.originalCurrency) : money(tx.amount, tx.currencyCode);
    const savedCategory = latestDraft.categoryId ? categories.find((c) => c.id === latestDraft.categoryId) : undefined;
    const { title, description } = buildSavedToast({
      kind: latestDraft.kind,
      amount: shownAmount,
      numberLocale: numberLocaleForUiLocale(locale),
      categoryName: savedCategory ? categoryLabel(savedCategory) : null,
      counterAccountName: latestCounterAccount?.name ?? null,
      pendingFx: tx.fxSource === "pending",
      offline,
      t,
    });
    toast(title, {
      description,
      duration: 5000,
      action: {
        label: t("capture.undo"),
        onClick: async () => {
          await transactionsRepo.softDelete(tx.id);
          // #018 — deshacer el gasto deshace el ajuste del día que creó.
          await undoCardOverrideAfterSave(household.id, cardOverrideId, tx.id);
          void queryClient.invalidateQueries({ queryKey: ["fx-suggested-rate"] });
          invalidateTransactions();
        },
      },
    });
  };

  // #085 — "Guardar N" de la voz multi-gasto: todo o nada (`saveVoiceBatch`
  // deshace lo guardado si uno falla) y UN solo Deshacer para el lote.
  const saveVoiceExpenses = async (items: VoiceBatchItem[]): Promise<boolean> => {
    if (!household || !userId) return false;
    const base = draftStoreApi.getState().draft;
    const numberLocale = numberLocaleForUiLocale(locale);
    try {
      const accountFor = (accountId: string | null) => {
        const found = accounts.find((a) => a.id === accountId);
        if (!found) throw new Error("voice-batch-account-missing");
        return found;
      };
      const drafts = items.map((item) => voiceBatchDraft(base, item, accountFor(item.accountId)));
      const saved = await saveVoiceBatch(
        drafts,
        async (draft) => (await saveDraftWithDetails({ draft, household, userId, account: accountFor(draft.accountId), numberLocale })).transaction,
        (id) => transactionsRepo.softDelete(id)
      );
      invalidateTransactions();
      for (const tx of saved) {
        recordSave(tx.id);
        usePwaStore.getState().recordExpenseSaved();
      }
      showUndoToast(
        t("capture.voice_sheet.multi.saved", { count: saved.length }),
        t("capture.undo"),
        async () => {
          for (const tx of saved) await transactionsRepo.softDelete(tx.id);
          invalidateTransactions();
        },
        t("common.undoFailed")
      );
      lastSavedKind.current = "expense";
      handleAfterSaveComplete();
      return true;
    } catch {
      invalidateTransactions();
      toast.error(t("capture.saveFailed"));
      return false;
    }
  };

  // Un solo guardado a la vez (chip + botón comparten la guardia). Si falla,
  // el aviso propone la salida y NO se toca el borrador: ni reset ni cierre.
  const runSave = useSaveGuard(() => {
    toast.error(t("capture.saveFailed"));
  });

  const handleAfterSaveComplete = () => {
    clearDiscardedDraft();
    // #031 — el ingreso que cubría el gasto ya se guardó: vuelve el gasto
    // estacionado, con todo su borrador, y la captura sigue abierta.
    // Red de seguridad: cualquier guardado con un gasto estacionado lo
    // devuelve, nunca se resetea con el gasto adentro.
    if (parked) {
      resumeParked();
      setStep("amount");
      return;
    }
    if (draft.burstMode) {
      resetForBurst();
      setStep("amount");
    } else {
      reset();
      // Sin esto, guardar desde el paso de categoría (elegida vía "Otras")
      // dejaba `step === "category"` cuando el fiber de esta pantalla se
      // reutiliza en la próxima apertura (ver el efecto atado a `pathname`
      // más arriba) — la próxima vez que se abría `/add` aparecía la grilla
      // en vez del keypad.
      setStep("amount");
      onClose?.({ saved: true, kind: lastSavedKind.current ?? draft.kind });
    }
  };

  // Camino único de "elegir categoría y guardar": lo usan el chip rápido y,
  // desde #033, las burbujas de "Otras" (`commitOnPick`). Devuelve true si
  // guardó; si no (monto en 0 o saldo insuficiente) la categoría queda marcada.
  const commitCategory = async (category: CategoryRow): Promise<boolean> => {
    setField("categoryId", category.id);
    // Atajo rápido: si ya hay un monto tipeado, elegir categoría guarda
    // directo (ahorra el paso de tocar "Guardar"). Si el monto todavía está
    // en 0 — categoría elegida ANTES de tipear el monto — no hay nada que
    // guardar: la categoría queda marcada y `canSave()` habilita el botón
    // recién cuando el monto deje de ser cero.
    if (!hasNonZeroAmount(draft.amountExpression, resolveAmountCurrency(draft, account, counterAccount), numberLocaleForUiLocale(locale))) return false;
    // Mismo gate que el botón "Guardar" — el atajo no puede saltearse el
    // bloqueo de saldo insuficiente. #031: el tap no puede quedar mudo —
    // háptico, pulso del aviso y re-anuncio (la categoría queda elegida).
    if (expenseInsufficientFunds()) {
      haptic("warning");
      setFundsPulse((n) => n + 1);
      return false;
    }
    // Sin `await` directo a `doSave`: la guardia evita el doble guardado por
    // doble tap y atrapa la falla (REC-03 / UX-05).
    if (!(await runSave(doSave))) return false;
    handleAfterSaveComplete();
    return true;
  };

  // Estado del borrador al abrir, para saber si se tocó algo (`isDraftDirty`).
  const [initialSnapshot] = useState(() => draftStoreApi.getState().draft);
  useEffect(() => {
    if (!dismissRef) return;
    dismissRef.current = (source) => {
      const state = draftStoreApi.getState();
      // Un cierre de verdad cierra la ventana del deshacer anterior (el click afuera no cierra nada).
      if (source !== "backdrop") clearDiscardedDraft();
      return captureDismissPolicy(source, state.parked ?? state.draft, initialSnapshot, (discarded) =>
        showUndoToast(
          t("capture.draftDiscarded"),
          t("capture.undo"),
          async () => {
            stashDiscardedDraft(discarded);
            router.push("/add");
          },
          t("common.undoFailed")
        )
      );
    };
  }, [dismissRef, draftStoreApi, initialSnapshot, router, t]);

  const handleCancel = () => {
    if (step === "category") {
      setStep("amount");
      return;
    }
    // #031 — cancelar el ingreso estacionado devuelve el gasto, no cierra.
    if (parked) {
      resumeParked();
      return;
    }
    clearDiscardedDraft();
    reset();
    onClose?.(lastSavedKind.current ? { saved: true, kind: lastSavedKind.current } : { saved: false });
  };

  if (!household || !userId) {
    return (
      <ScreenShell style={{ alignItems: "center", justifyContent: "center" }}>
        {inWindow ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 16, width: "100%", padding: "16px var(--screen-padding)" }} role="status" aria-label={t("common.loading")}>
            <Skeleton height={56} radius={16} />
            <Skeleton height={120} radius={16} />
            <Skeleton height={320} radius={16} />
          </div>
        ) : (
          <p className="t-body" style={{ color: "var(--text-secondary)" }}>
            {t("common.loading")}
          </p>
        )}
      </ScreenShell>
    );
  }

  // El botón de guardar vive SOLO en el paso del monto (al lado de "=" en
  // `AmountStep.footerButton`) — guardar nunca ocurre desde la grilla de
  // categorías. Antes este mismo botón se reusaba en el paso de categoría
  // y ahí caía siempre a "Guardar": elegir una categoría desde "Otras"
  // disparaba el movimiento en el acto, sin que la persona pudiera
  // completar nota/comercio/fecha ni arrepentirse de cargarlo todavía.
  // #031 — "Cargar ingreso": el gasto queda estacionado y esta misma captura
  // pasa a ingreso en la cuenta, con el faltante ya cargado.
  const handleAddIncome = (shortfall: bigint | null) => {
    if (!account) return;
    parkDraft(
      buildIncomeDraftForShortfall({
        parked: draftStoreApi.getState().draft,
        accountId: account.id,
        amountExpression: shortfall === null ? "" : amountToExpression(shortfall, account.currencyCode, locale),
      })
    );
    setStep("amount");
  };

  const nextOrSaveButton = (
    <MorphButton
      disabled={!canSave()}
      onConfirm={async () => {
        if (draft.kind !== "transfer" && step === "amount" && !draft.categoryId) {
          setStep("category");
          return;
        }
        // `runSave` devuelve false si falló (ya avisó) o si había otro
        // guardado en curso: en ambos casos tiene que lanzar para que el
        // botón vuelva a idle en vez de animar un éxito que no ocurrió.
        if (!(await runSave(doSave))) throw new Error("save-not-completed");
      }}
      // El toast ya salió desde `runSave`; evita relanzar al handler del clic.
      onError={() => undefined}
      onComplete={handleAfterSaveComplete}
    >
      {step === "amount" && draft.kind !== "transfer" && !draft.categoryId ? t("capture.next") : t("capture.save")}
    </MorphButton>
  );

  // El botón de la grilla de categorías SOLO acepta la selección y vuelve
  // al monto — nunca guarda. Deshabilitado sin categoría elegida todavía
  // (la burbuja "Usar '{name}' en general" al entrar a subcategorías ya
  // deja una marcada, así que no es un caso raro llegar acá sin ninguna).
  const categoryConfirmButton = (
    <Button variant="primary" disabled={!draft.categoryId} onClick={() => setStep("amount")}>
      {t("capture.category.confirm")}
    </Button>
  );

  return (
    <ScreenShell
      // En la ventana de desktop el header de `Modal` ya da aire arriba y el pie fijo trae su propio padding: cada px cuenta a 1024×768 (#129).
      style={{ padding: inWindow ? "0 var(--screen-padding)" : "16px var(--screen-padding) calc(var(--screen-padding) + env(safe-area-inset-bottom))", gap: 16 }}
      onClick={(e) => e.stopPropagation()}
    >
      {/* En la ventana de desktop la X es la de `Modal`: acá queda solo el
          "volver" interno (categorías / gasto estacionado) y el contador de ráfaga. */}
      {!inWindow || step === "category" || parked || draft.burstMode ? (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          {!inWindow || step === "category" || parked ? (
            <IconButton
              icon={step === "category" || parked ? "chevron-left" : "close"}
              ariaLabel={step === "category" ? t("capture.back") : parked ? t("capture.funds.backToExpense") : t("capture.close")}
              onClick={handleCancel}
              style={{ margin: -11 }}
            />
          ) : (
            <span />
          )}
          {draft.burstMode ? (
            <span className="t-label" style={{ color: "var(--text-secondary)" }}>
              {t("capture.burstCount", { count: draft.burstCount })}
            </span>
          ) : null}
        </div>
      ) : null}

      {step === "amount" ? (
        <AmountStep
          draft={draft}
          accounts={accounts}
          frequent={frequentCategories}
          categories={sameKindCategories}
          account={account}
          counterAccount={counterAccount}
          householdId={household.id}
          baseCurrency={household.baseCurrency}
          transactions={transactions}
          onCounterFxRateChange={(rate) => setField("counterFxRateOverride", rate)}
          onCaptureFxRateChange={(rate) => setField("captureFxRateOverride", rate)}
          onUseMarketRate={() => {
            setField("captureRateScope", "market");
            setField("captureFxRateOverride", null);
          }}
          onOpenCurrencyPicker={() => setSheet("currency")}
          onKindChange={setKind}
          onAmountKey={handleAmountKey}
          onAmountChange={(expression) => setField("amountExpression", expression)}
          onOpenAccountPicker={() => setSheet("account")}
          onSelectAccount={handleSelectAccount}
          onAddIncome={handleAddIncome}
          parkedDraft={parked}
          fundsPulse={fundsPulse}
          onOpenCounterAccountPicker={() => setSheet("counterAccount")}
          onInvertTransfer={() => {
            const from = draft.accountId;
            setField("accountId", draft.counterAccountId);
            setField("counterAccountId", from);
            // El destino ahora es el origen anterior: no es "el sugerido".
            counterSuggestedRef.current = null;
            // Invertir el par también invierte a qué lado corresponde el
            // rate — más simple y seguro pedirlo de nuevo que arrastrar un
            // ajuste manual que ya no aplica al par nuevo.
            setField("counterFxRateOverride", null);
            // Un monto anclado al destino (p. ej. "pagar tarjeta") deja de
            // tener sentido apenas se invierte el par — vuelve al default
            // en vez de arrastrar un pin que ya no describe lo que se ve.
            setField("amountPinnedTo", "account");
          }}
          onQuickCategory={async (category) => {
            await commitCategory(category);
          }}
          onOpenCategoryPicker={() => setStep("category")}
          onOpenDetails={() => setSheet("details")}
          onVoice={() => setSheet("voice")}
          footerButton={nextOrSaveButton}
        />
      ) : (
        <>
          <CategoryStep
            categories={sameKindCategories}
            selectedId={draft.categoryId}
            onSelect={(c) => setField("categoryId", c.id)}
            onCreate={handleCreateCategory}
            commitOnPick
            onCommit={async (category) => {
              // Si no guardó (monto en 0 o saldo insuficiente) se vuelve al
              // monto, igual que "Listo": ahí el botón explica el bloqueo.
              if (!(await commitCategory(category))) setStep("amount");
            }}
          />
          <div style={{ marginTop: "auto", ...(inWindow ? { position: "sticky", bottom: 0, background: "var(--page)", paddingBottom: 20 } : null) }}>{categoryConfirmButton}</div>
        </>
      )}

      <CurrencyPickerSheet
        open={sheet === "currency"}
        onClose={() => setSheet("none")}
        householdId={household.id}
        baseCurrency={household.baseCurrency}
        accounts={accounts}
        transactions={transactions}
        accountCurrency={account?.currencyCode}
        value={draft.currency}
        onChange={(code) => {
          currencyTouchedRef.current = true;
          setField("currency", code);
          // Cambiar de moneda invalida un rate tocado a mano para el par
          // anterior: dejarlo puesto aplicaría la tasa de USD/UYU a un par
          // que ya no es ese, en silencio.
          setField("captureFxRateOverride", null);
          setField("captureRateScope", "card");
        }}
        rateDate={draft.occurredAt.slice(0, 10)}
        rateScope={captureScopeFor(account, draft)}
      />

      <AccountPickerSheet
        open={sheet === "account"}
        title={t("capture.accountPicker.sourceTitle")}
        accounts={sourcePickerAccounts(accounts, draft.kind, draft.counterAccountId)}
        transactions={transactions}
        baseCurrency={household.baseCurrency}
        onSelect={handleSelectAccount}
        onClose={() => setSheet("none")}
      />
      <AccountPickerSheet
        open={sheet === "counterAccount"}
        title={t("capture.accountPicker.destinationTitle")}
        accounts={destinationPickerAccounts(accounts, draft.accountId)}
        transactions={transactions}
        baseCurrency={household.baseCurrency}
        onSelect={(a) => {
          setField("counterAccountId", a.id);
          setField("counterFxRateOverride", null);
          // Elegido a mano: deja de ser recalculable al cambiar el origen.
          counterSuggestedRef.current = null;
        }}
        onClose={() => setSheet("none")}
      />
      <DetailsSheet
        open={sheet === "details"}
        onClose={() => setSheet("none")}
        draft={draft}
        accounts={accounts}
        onSetField={setField}
        onSelectAccount={handleSelectAccount}
        tags={tags}
        frequentTags={frequentTags}
        onCreateTag={handleCreateTag}
        payees={payees}
        frequentPayees={frequentPayees}
      />
      <VoiceCaptureSheet
        open={sheet === "voice"}
        onClose={() => setSheet("none")}
        categories={categories}
        tags={tags}
        localCurrencyCode={household?.baseCurrency ?? null}
        accounts={voiceAccounts}
        defaultAccountId={defaultAccount?.id ?? null}
        numberLocale={numberLocaleForUiLocale(locale)}
        onSaveMany={saveVoiceExpenses}
        onApply={({ amountExpression, payeeName, kind: voiceKind, categoryId, currencyCode, tagIds }) => {
          if (amountExpression) setField("amountExpression", amountExpression);
          if (payeeName) setField("payeeName", payeeName);
          // Con un gasto estacionado la voz no cambia el tipo: pisaría el desvío.
          if (voiceKind && !parked) setKind(voiceKind);
          if (categoryId) setField("categoryId", categoryId);
          if (tagIds.length > 0) setField("tagIds", tagIds);
          // D33 — "ingresaron 2500 dólares de sueldo": si hay UNA sola
          // cuenta en esa moneda, es el destino obvio (nadie tiene que
          // elegir entre una opción). Con cero o más de una, adivinar cuál
          // es peor que no tocar nada — el monto entra como "moneda
          // original" sobre la cuenta ya elegida (mismo mecanismo que el
          // prefill de "pagar tarjeta"), convertido a la moneda de la
          // cuenta, y el usuario cambia de cuenta a mano si no era esa.
          if (currencyCode && (voiceKind ?? draft.kind) !== "transfer" && currencyCode !== account?.currencyCode) {
            // La moneda dicha por voz es una elección explícita: cambiar de
            // cuenta después no la pisa.
            currencyTouchedRef.current = true;
            const matches = voiceCurrencyMatches(accounts, currencyCode);
            if (matches.length === 1) {
              setField("accountId", matches[0]!.id);
              setField("currency", "");
            } else {
              setField("currency", currencyCode);
            }
          }
        }}
      />
    </ScreenShell>
  );
}
