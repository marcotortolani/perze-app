// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountRow } from "@/lib/db/schema";
import messages from "../../../messages/es.json";
import { VoiceCaptureSheet } from "./VoiceCaptureSheet";

type Handler = ((event: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
const recognitions: { onresult: Handler }[] = [];

class FakeRecognition {
  lang = "";
  continuous = false;
  interimResults = false;
  onresult: Handler = null;
  onerror = null;
  onend = null;
  constructor() {
    recognitions.push(this);
  }
  start() {}
  stop() {}
}

function say(text: string) {
  act(() => {
    recognitions.at(-1)?.onresult?.({ results: [{ isFinal: true, 0: { transcript: text } }] });
  });
}

function account(over: Partial<AccountRow> & { id: string; name: string }): AccountRow {
  return { householdId: "h-1", ownerId: "u-1", kind: "checking", currencyCode: "UYU", countryCode: null, currentBalance: 10_000_000n, archivedAt: null, sortOrder: 0, ...over } as AccountRow;
}

// Cuentas de ejemplo de la demo, más una Visa.
const accounts = [account({ id: "acc-cash", name: "Efectivo" }), account({ id: "acc-brou", name: "Brou Débito" }), account({ id: "acc-visa", name: "Visa", kind: "credit_card", currentBalance: 0n })];
const categories = [
  { id: "cat-cafe", name: "Café", kind: "expense" as const },
  { id: "cat-transport", name: "Transporte", kind: "expense" as const },
  { id: "cat-salary", name: "Sueldo", kind: "income" as const },
];

function renderSheet(props: Partial<Parameters<typeof VoiceCaptureSheet>[0]> = {}) {
  const onApply = vi.fn();
  const onSaveMany = vi.fn(async () => true);
  const onClose = vi.fn();
  render(
    <NextIntlClientProvider locale="es" messages={messages} onError={() => {}}>
      <VoiceCaptureSheet open onClose={onClose} categories={categories} tags={[]} onApply={onApply} accounts={accounts} defaultAccountId="acc-cash" onSaveMany={onSaveMany} {...props} />
    </NextIntlClientProvider>
  );
  return { onApply, onSaveMany, onClose };
}

beforeEach(() => {
  (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition = FakeRecognition;
});

afterEach(() => {
  cleanup();
  recognitions.length = 0;
  delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
});

describe("VoiceCaptureSheet — #085 voz multi-gasto", () => {
  it("'café 3.500 y nafta 20 mil con la Visa' muestra 2 borradores y 'Guardar 2' los guarda juntos", async () => {
    const { onSaveMany, onApply, onClose } = renderSheet();
    say("café 3.500 y nafta 20 mil con la Visa");

    expect(screen.getByRole("list", { name: "2 gastos para revisar" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Visa" })).toHaveLength(2);
    // La nafta no matchea categoría: hay que elegirla antes de guardar.
    const save = screen.getByRole("button", { name: "Guardar 2" });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Elegí categoría" }));
    fireEvent.click(screen.getByRole("option", { name: "Transporte" }));
    expect((save as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(save);
    await act(async () => {});
    expect(onSaveMany).toHaveBeenCalledWith([
      { amountExpression: "3500", payeeName: "café", categoryId: "cat-cafe", accountId: "acc-visa", currencyCode: null },
      { amountExpression: "20000", payeeName: "nafta", categoryId: "cat-transport", accountId: "acc-visa", currencyCode: null },
    ]);
    expect(onClose).toHaveBeenCalled();
    expect(onApply).not.toHaveBeenCalled();
  });

  it("una frase con un solo gasto se comporta como hoy: resumen y 'Usar esto'", () => {
    const { onApply, onSaveMany } = renderSheet();
    say("gasté 1200 en el café");
    expect(screen.queryByRole("list")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Usar esto" }));
    expect(onApply).toHaveBeenCalledWith({ amountExpression: "1200", payeeName: "café", kind: "expense", categoryId: "cat-cafe", currencyCode: null, tagIds: [] });
    expect(onSaveMany).not.toHaveBeenCalled();
  });

  it("no deja guardar si el lote deja una cuenta de liquidez en negativo", () => {
    renderSheet({ accounts: [account({ id: "acc-cash", name: "Efectivo", currentBalance: 500_000n })] });
    say("café 3.000 y café 3.000");
    expect(screen.getByRole("status").textContent).toContain("Efectivo");
    expect((screen.getByRole("button", { name: "Guardar 2" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
