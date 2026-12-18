// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import es from "../../../messages/es.json";
import { CaptureTokensSection } from "./CaptureTokensSection";

vi.mock("@/hooks/use-current-household", () => ({ useCurrentHousehold: () => ({ data: { id: "hh-1", baseCurrency: "UYU" } }) }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));

const demo = vi.fn();
vi.mock("@/lib/demo/demo-mode", () => ({ isDemoModeActive: () => demo() }));

const rows = [{ id: "t1", name: "Atajo iPhone", token_prefix: "pz_abc123", created_at: "2026-01-01T00:00:00Z", last_used_at: null }];
const builder = {
  select: vi.fn(),
  eq: vi.fn(),
  is: vi.fn(),
  order: vi.fn(),
};
const rpc = vi.fn();
const from = vi.fn();
const createClient = vi.fn();
vi.mock("@/lib/supabase/client", () => ({ createClient: () => createClient() }));

const messages = { securityPage: { captureTokens: es.securityPage.captureTokens } };
const ct = es.securityPage.captureTokens;

function renderSection() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="es" messages={messages}>
        <CaptureTokensSection />
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  demo.mockReset().mockReturnValue(false);
  for (const k of ["select", "eq", "is"] as const) builder[k].mockReset().mockReturnValue(builder);
  builder.order.mockReset().mockResolvedValue({ data: rows, error: null });
  from.mockReset().mockReturnValue(builder);
  rpc.mockReset().mockResolvedValue({ data: null, error: null });
  createClient.mockReset().mockReturnValue({ from, rpc });
});
afterEach(cleanup);

describe("CaptureTokensSection", () => {
  it("lista los tokens propios con nombre y prefijo, filtrando por hogar y no revocados", async () => {
    renderSection();
    expect(await screen.findByText("Atajo iPhone")).toBeTruthy();
    expect(screen.getByText(/pz_abc123…/)).toBeTruthy();
    expect(from).toHaveBeenCalledWith("capture_tokens");
    expect(builder.eq).toHaveBeenCalledWith("household_id", "hh-1");
    expect(builder.is).toHaveBeenCalledWith("revoked_at", null);
  });

  it("crea con el nombre recortado, muestra el token una sola vez y lo oculta con Listo", async () => {
    rpc.mockResolvedValue({ data: [{ token: "pz_secret_plain" }], error: null });
    renderSection();
    await screen.findByText("Atajo iPhone");
    fireEvent.change(screen.getByLabelText(ct.nameLabel), { target: { value: "  Mi script  " } });
    fireEvent.click(screen.getByRole("button", { name: ct.create }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("create_capture_token", { p_household_id: "hh-1", p_name: "Mi script" }));
    expect(await screen.findByDisplayValue("pz_secret_plain")).toBeTruthy();
    expect(screen.getByText(ct.newTokenHint)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: ct.done }));
    expect(screen.queryByDisplayValue("pz_secret_plain")).toBeNull();
    expect(screen.queryByText(ct.newTokenHint)).toBeNull();
  });

  it("revocar necesita dos toques", async () => {
    renderSection();
    await screen.findByText("Atajo iPhone");
    fireEvent.click(screen.getByRole("button", { name: ct.revoke }));
    expect(rpc).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: ct.confirmRevoke }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("revoke_capture_token", { p_id: "t1" }));
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("en demo muestra el aviso y nunca crea el cliente", () => {
    demo.mockReturnValue(true);
    renderSection();
    expect(screen.getByText(ct.demoUnavailable)).toBeTruthy();
    expect(createClient).not.toHaveBeenCalled();
  });
});
