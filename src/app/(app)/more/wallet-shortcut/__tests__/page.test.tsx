// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../../../../../messages/en.json";
import WalletShortcutPage from "../page";

/** #089 — página del atajo de Wallet: token (una sola vez), endpoint, tarjetas, guía y demo. */

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));
vi.mock("@/design-system", async (importActual) => ({ ...(await importActual<typeof import("@/design-system")>()), usePageHeader: () => undefined }));
vi.mock("@/hooks/use-current-household", () => ({ useCurrentHousehold: () => ({ data: { id: "hh-1" } }) }));
const accounts = [
  { id: "a1", name: "Visa Itaú", kind: "credit_card", currencyCode: "UYU", archivedAt: null, deletedAt: null },
  { id: "a2", name: "Caja", kind: "cash", currencyCode: "UYU", archivedAt: null, deletedAt: null },
  { id: "a3", name: "Vieja", kind: "cash", currencyCode: "UYU", archivedAt: "2026-01-01", deletedAt: null },
];
const accountsState = vi.hoisted(() => ({ empty: false }));
vi.mock("@/hooks/use-accounts", () => ({ useAccounts: (id: string | undefined) => ({ data: id ? (accountsState.empty ? [] : accounts) : undefined }) }));
vi.mock("@/stores/format-preferences-store", () => ({ useDateFormatPreference: () => "locale" }));
const demo = vi.hoisted(() => ({ active: false }));
vi.mock("@/lib/demo/demo-mode", () => ({ isDemoModeActive: () => demo.active }));
const constants = vi.hoisted(() => ({ url: "" }));
vi.mock("@/features/wallet-shortcut/constants", () => ({
  get WALLET_SHORTCUT_ICLOUD_URL() { return constants.url; },
  WALLET_CAPTURE_PATH: "/api/capture/wallet",
}));

const repo = vi.hoisted(() => ({
  getActiveCaptureToken: vi.fn(),
  createCaptureToken: vi.fn(),
  revokeCaptureToken: vi.fn(),
  listWalletCards: vi.fn(),
  addWalletCard: vi.fn(),
  removeWalletCard: vi.fn(),
}));
vi.mock("@/lib/repos/wallet-capture-repo", () => ({ walletCaptureRepo: repo }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));

async function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={{ ...en, ds: { ...en.ds } }}>
          <WalletShortcutPage />
        </NextIntlClientProvider>
      </QueryClientProvider>
    );
  });
  if (!demo.active) await screen.findByText(en.walletShortcutPage.guideSection);
}

describe("WalletShortcutPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    demo.active = false;
    accountsState.empty = false;
    constants.url = "";
    repo.getActiveCaptureToken.mockResolvedValue(null);
    repo.listWalletCards.mockResolvedValue([{ id: "c1", cardName: "Visa 1234", accountId: "a2" }]);
    repo.createCaptureToken.mockResolvedValue("perze_secret");
    repo.revokeCaptureToken.mockResolvedValue(undefined);
    repo.addWalletCard.mockResolvedValue(undefined);
    repo.removeWalletCard.mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn().mockResolvedValue(undefined) }, configurable: true });
  });
  afterEach(cleanup);

  it("en demo explica que necesita cuenta real y no llama a Supabase", async () => {
    demo.active = true;
    await renderPage();
    expect(screen.getByText(en.walletShortcutPage.demoNotice)).toBeTruthy();
    expect(repo.getActiveCaptureToken).not.toHaveBeenCalled();
    expect(repo.listWalletCards).not.toHaveBeenCalled();
  });

  it("muestra la URL del endpoint de esta instancia y las tarjetas mapeadas", async () => {
    await renderPage();
    expect((screen.getByLabelText("URL") as HTMLInputElement).value).toBe(`${window.location.origin}/api/capture/wallet`);
    expect(screen.getByText("Visa 1234")).toBeTruthy();
    expect(screen.getByText("Caja")).toBeTruthy();
  });

  it("genera el token con la cuenta por defecto, lo muestra una vez con aviso y permite copiarlo", async () => {
    await renderPage();
    await act(async () => { fireEvent.click(screen.getByText(en.walletShortcutPage.generate)); });
    expect(repo.createCaptureToken).toHaveBeenCalledWith("hh-1", "a1");
    expect((screen.getByLabelText(en.walletShortcutPage.tokenLabel) as HTMLInputElement).value).toBe("perze_secret");
    expect(screen.getByText(en.walletShortcutPage.tokenOnceWarning)).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByText(en.walletShortcutPage.copyToken)); });
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith("perze_secret");
  });

  it("con token activo ofrece revocar y muestra el último uso", async () => {
    repo.getActiveCaptureToken.mockResolvedValue({ id: "t1", defaultAccountId: "a2", createdAt: "2026-02-01T12:00:00Z", lastUsedAt: null });
    await renderPage();
    expect(screen.getByText(en.walletShortcutPage.tokenNeverUsed)).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByText(en.walletShortcutPage.revoke)); });
    expect(repo.revokeCaptureToken).toHaveBeenCalledWith("hh-1");
  });

  it("sin cuentas elegibles y con token activo, igual permite revocarlo", async () => {
    accountsState.empty = true;
    repo.getActiveCaptureToken.mockResolvedValue({ id: "t1", defaultAccountId: "a2", createdAt: "2026-02-01T12:00:00Z", lastUsedAt: null });
    await renderPage();
    expect(screen.getByText(en.walletShortcutPage.noAccounts)).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByText(en.walletShortcutPage.revoke)); });
    expect(repo.revokeCaptureToken).toHaveBeenCalledWith("hh-1");
  });

  it("agrega una tarjeta con su cuenta y quita otra", async () => {
    await renderPage();
    await act(async () => { fireEvent.click(screen.getByText(en.walletShortcutPage.addCard)); });
    await act(async () => { fireEvent.change(screen.getByLabelText(new RegExp(en.walletShortcutPage.cardName)), { target: { value: "  Master 9 " } }); });
    await act(async () => { fireEvent.click(screen.getByText("Save")); });
    expect(repo.addWalletCard).toHaveBeenCalledWith("hh-1", "Master 9", "a1");
    await act(async () => { fireEvent.click(screen.getByLabelText("Remove card Visa 1234")); });
    expect(repo.removeWalletCard).toHaveBeenCalledWith("c1");
  });

  it("el botón de descarga solo aparece con link de iCloud", async () => {
    await renderPage();
    expect(screen.queryByText(en.walletShortcutPage.downloadShortcut)).toBeNull();
    cleanup();
    constants.url = "https://www.icloud.com/shortcuts/abc";
    await renderPage();
    expect(screen.getByText(en.walletShortcutPage.downloadShortcut)).toBeTruthy();
  });

  it("la guía incluye los pasos, el POST y las notas (cualquier país, sin Android)", async () => {
    await renderPage();
    expect(screen.getByText(en.walletShortcutPage.guide.step4.title)).toBeTruthy();
    expect(screen.getByText("POST")).toBeTruthy();
    expect(screen.getByText("merchant")).toBeTruthy();
    expect(screen.getByText(en.walletShortcutPage.noteAndroid)).toBeTruthy();
    expect(screen.getAllByRole("img").length).toBe(4);
  });
});
