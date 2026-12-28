// Sin DOM a propósito (entorno node): es el render del servidor.
import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { Modal } from "./modal";

let desktop = false;
vi.mock("next/navigation", () => ({ useRouter: () => ({ back: vi.fn() }), usePathname: () => "/add" }));
vi.mock("@/hooks/use-is-desktop", () => ({ useIsDesktop: () => desktop }));
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/components/motion", () => ({ useMotionIntensity: () => "minimal" }));

it.each([false, true])("renders nothing on the server instead of throwing (desktop: %s)", (value) => {
  desktop = value;
  expect(renderToString(<Modal>contenido</Modal>)).toBe("");
});
