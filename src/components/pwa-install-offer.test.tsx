// @vitest-environment happy-dom
import type { ReactNode } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePwaStore, type BeforeInstallPromptEvent } from "@/stores/pwa-store";
import { useOnboardingStore } from "@/stores/onboarding-store";
import { PwaInstallOffer } from "./pwa-install-offer";

let mockPathname = "/";
vi.mock("next/navigation", () => ({ usePathname: () => mockPathname }));
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/design-system", () => ({
  Sheet: ({ open, children }: { open?: boolean; children?: ReactNode }) => (open ? <div data-testid="sheet">{children}</div> : null),
  Button: ({ children, onClick }: { children?: ReactNode; onClick?: () => void }) => <button onClick={onClick}>{children}</button>,
  Icon: () => null,
}));

const fakePrompt = { prompt: async () => undefined, userChoice: Promise.resolve({ outcome: "dismissed" as const }) } as unknown as BeforeInstallPromptEvent;

function setExpenses(n: number) {
  act(() => usePwaStore.setState({ expensesSaved: n }));
}

describe("PwaInstallOffer", () => {
  beforeEach(() => {
    mockPathname = "/";
    window.matchMedia = ((q: string) => ({ matches: false, media: q })) as unknown as typeof window.matchMedia;
    usePwaStore.setState({ expensesSaved: 0, offerPhase: "pending", declinedAtCount: 0, deferredPrompt: fakePrompt });
    useOnboardingStore.getState().setField("firstTxStep", null);
  });
  afterEach(cleanup);

  it("no abre al montar con el contador ya alto", () => {
    usePwaStore.setState({ expensesSaved: 10, offerPhase: "declined", declinedAtCount: 0 });
    render(<PwaInstallOffer />);
    expect(screen.queryByTestId("sheet")).toBeNull();
  });

  it("abre al guardar el primer gasto", () => {
    render(<PwaInstallOffer />);
    setExpenses(1);
    expect(screen.getByTestId("sheet")).toBeTruthy();
  });

  it("no sale con firstTxStep activo", () => {
    act(() => useOnboardingStore.getState().setField("firstTxStep", "install"));
    render(<PwaInstallOffer />);
    setExpenses(1);
    expect(screen.queryByTestId("sheet")).toBeNull();
  });

  it("espera a que se cierre la captura y abre entonces", () => {
    mockPathname = "/add";
    const { rerender } = render(<PwaInstallOffer />);
    setExpenses(1);
    expect(screen.queryByTestId("sheet")).toBeNull();

    mockPathname = "/";
    rerender(<PwaInstallOffer />);
    expect(screen.getByTestId("sheet")).toBeTruthy();
  });
});
