// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import OnboardingVerifyPage from "../page";

/** UX-08 — error de red en verify: conserva el código, ofrece reintentar y nunca duplica `verifyOtp`. */

const verifyOtp = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth: { verifyOtp, signInWithOtp: vi.fn() } }) }));
vi.mock("@/lib/onboarding/resolve-destination", () => ({ resolveOnboardingDestination: vi.fn().mockResolvedValue("/onboarding/profile") }));
vi.mock("@/lib/onboarding/pending-invite", () => ({ getPendingInviteCode: () => null }));
vi.mock("@/stores/onboarding-store", () => ({
  useOnboardingStore: (sel: (s: { draft: { email: string } }) => unknown) => sel({ draft: { email: "a@b.com" } }),
}));

const messages = {
  app: { name: "PERZE" },
  ds: { otpInput: { groupLabel: "Código", digitLabel: "Dígito {index} de {total}", pasteCode: "Pegar" }, iconButton: {} },
  onboarding: {
    verify: { back: "Volver", title: "Revisá tu email", sentTo: "Código a <b>{email}</b>", yourEmail: "tu email", resend: "Reenviar", resendCooldown: "En {seconds}s", resent: "ok", changeEmail: "Cambiar email" },
    auth: { checkError: "check" },
    authError: { rateLimit: "rate", network: "Sin conexión", otpExpired: "venció", invalidCode: "inválido", generic: "generic", retry: "Reintentar" },
  },
};

const networkError = { name: "AuthRetryableFetchError", status: 0, message: "Failed to fetch" };
const box = (i: number) => screen.getByLabelText(`Dígito ${i} de 6`) as HTMLInputElement;

async function renderPage() {
  await act(async () => {
    render(
      <NextIntlClientProvider locale="es" messages={messages}>
        <OnboardingVerifyPage />
      </NextIntlClientProvider>,
    );
  });
}

describe("OnboardingVerifyPage — verificación", () => {
  beforeEach(() => verifyOtp.mockReset());
  afterEach(cleanup);

  it("un error de red conserva el código y no marca el input como inválido", async () => {
    verifyOtp.mockResolvedValue({ error: networkError });
    await renderPage();
    await act(async () => { fireEvent.change(box(1), { target: { value: "123456" } }); });
    expect(screen.getByText("Sin conexión")).toBeTruthy();
    expect(box(1).value).toBe("1");
    expect(box(6).value).toBe("6");
    expect(box(1).getAttribute("aria-invalid")).toBeNull();
    expect(screen.queryByText("venció")).toBeNull();
  });

  it("Reintentar vuelve a verificar una sola vez, aunque se toque dos veces seguidas", async () => {
    verifyOtp.mockResolvedValueOnce({ error: networkError }).mockResolvedValue({ error: networkError });
    await renderPage();
    await act(async () => { fireEvent.change(box(1), { target: { value: "123456" } }); });
    expect(verifyOtp).toHaveBeenCalledTimes(1);
    const retry = screen.getByText("Reintentar");
    await act(async () => {
      fireEvent.click(retry);
      fireEvent.click(retry);
    });
    expect(verifyOtp).toHaveBeenCalledTimes(2);
    expect(verifyOtp).toHaveBeenLastCalledWith({ email: "a@b.com", token: "123456", type: "email" });
  });

  it("un doble tap rápido produce una sola llamada a verifyOtp", async () => {
    let finish: (v: { error: typeof networkError }) => void = () => {};
    verifyOtp.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    await renderPage();
    await act(async () => {
      fireEvent.change(box(1), { target: { value: "123456" } });
      fireEvent.change(box(1), { target: { value: "654321" } });
    });
    expect(verifyOtp).toHaveBeenCalledTimes(1);
    await act(async () => { finish({ error: networkError }); });
  });
});
