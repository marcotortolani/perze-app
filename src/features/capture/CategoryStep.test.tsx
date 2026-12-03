// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CategoryRow } from "@/lib/db/schema";
import { CategoryStep } from "./CategoryStep";

afterEach(cleanup);

function category(overrides: Partial<CategoryRow>): CategoryRow {
  return {
    id: "cat",
    householdId: "h-1",
    parentId: null,
    name: "Cat",
    i18nKey: null,
    icon: "cart",
    color: "#000000",
    kind: "expense",
    nature: "variable",
    isSystem: false,
    sortOrder: 0,
    archivedAt: null,
    visibility: "shared",
    ownerId: null,
    createdBy: "u-1",
    createdAt: "2026-12-02T12:00:00.000Z",
    updatedAt: "2026-12-02T12:00:00.000Z",
    deletedAt: null,
    clientRev: 1,
    ...overrides,
  } as CategoryRow;
}

const comida = category({ id: "comida", name: "Comida" });
const salud = category({ id: "salud", name: "Salud" });
const farmacia = category({ id: "farmacia", name: "Farmacia", parentId: "salud" });
const categories = [comida, salud, farmacia];

function renderStep(props: { commitOnPick?: boolean; onCommit?: (c: CategoryRow) => void | Promise<void> }) {
  const onSelect = vi.fn();
  render(
    <NextIntlClientProvider locale="es" messages={{ capture: { category: { selectGeneral: "Usar general {name}" } } }} onError={() => {}}>
      <CategoryStep categories={categories} selectedId={null} onSelect={onSelect} onCreate={async () => comida} {...props} />
    </NextIntlClientProvider>,
  );
  return { onSelect };
}

describe("CategoryStep con commitOnPick", () => {
  it("una burbuja sin hijas guarda", async () => {
    const onCommit = vi.fn();
    renderStep({ commitOnPick: true, onCommit });
    await act(async () => {
      fireEvent.click(screen.getByText("Comida"));
    });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith(comida);
  });

  it("una burbuja con hijas abre las hijas y no guarda", async () => {
    const onCommit = vi.fn();
    renderStep({ commitOnPick: true, onCommit });
    await act(async () => {
      fireEvent.click(screen.getByText("Salud"));
    });
    expect(onCommit).not.toHaveBeenCalled();
    expect(screen.getByText("Farmacia")).toBeTruthy();
  });

  it("tocar una hija guarda", async () => {
    const onCommit = vi.fn();
    renderStep({ commitOnPick: true, onCommit });
    await act(async () => {
      fireEvent.click(screen.getByText("Salud"));
    });
    await act(async () => {
      fireEvent.click(screen.getByText("Farmacia"));
    });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith(farmacia);
  });

  it("'Usar general' guarda la madre", async () => {
    const onCommit = vi.fn();
    renderStep({ commitOnPick: true, onCommit });
    await act(async () => {
      fireEvent.click(screen.getByText("Salud"));
    });
    await act(async () => {
      fireEvent.click(screen.getByText("Usar general Salud"));
    });
    expect(onCommit).toHaveBeenCalledWith(salud);
  });

  it("dos taps seguidos guardan una sola vez", async () => {
    const onCommit = vi.fn(() => new Promise<void>((resolve) => setTimeout(resolve, 10)));
    renderStep({ commitOnPick: true, onCommit });
    const bubble = screen.getByText("Comida");
    await act(async () => {
      fireEvent.click(bubble);
      fireEvent.click(bubble);
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(onCommit).toHaveBeenCalledTimes(1);
  });
});

describe("CategoryStep con commitOnPick: guardado en curso y búsqueda", () => {
  it("si onCommit rechaza, un segundo tap vuelve a llamarlo", async () => {
    const onCommit = vi.fn().mockRejectedValueOnce(new Error("boom")).mockResolvedValue(undefined);
    renderStep({ commitOnPick: true, onCommit });
    await act(async () => {
      fireEvent.click(screen.getByText("Comida"));
    });
    await act(async () => {
      fireEvent.click(screen.getByText("Comida"));
    });
    expect(onCommit).toHaveBeenCalledTimes(2);
  });

  it("un tap en otra burbuja mientras guarda no la selecciona", async () => {
    const onCommit = vi.fn(() => new Promise<void>((resolve) => setTimeout(resolve, 10)));
    const { onSelect } = renderStep({ commitOnPick: true, onCommit });
    await act(async () => {
      fireEvent.click(screen.getByText("Comida"));
      fireEvent.click(screen.getByText("Salud"));
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(comida);
  });

  it("en la búsqueda, una madre con hijas abre las hijas y no guarda", async () => {
    const onCommit = vi.fn();
    renderStep({ commitOnPick: true, onCommit });
    await act(async () => {
      fireEvent.change(screen.getByPlaceholderText("capture.category.searchPlaceholder"), { target: { value: "Salud" } });
    });
    await act(async () => {
      fireEvent.click(screen.getByText("Salud"));
    });
    expect(onCommit).not.toHaveBeenCalled();
    expect(screen.getByText("Farmacia")).toBeTruthy();
  });
});

describe("CategoryStep sin commitOnPick", () => {
  it("elegir solo selecciona, no guarda", async () => {
    const onCommit = vi.fn();
    const { onSelect } = renderStep({ onCommit });
    await act(async () => {
      fireEvent.click(screen.getByText("Comida"));
    });
    expect(onSelect).toHaveBeenCalledWith(comida);
    expect(onCommit).not.toHaveBeenCalled();
  });
});
