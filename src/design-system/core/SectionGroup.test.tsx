// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SectionGroup } from "./SectionGroup";

afterEach(cleanup);

describe("SectionGroup — headerLevel", () => {
  it("default caption: 11px en mayúsculas (sin cambios para el resto de la app)", () => {
    render(<SectionGroup label="Grupo" count={2}>x</SectionGroup>);
    const h = screen.getByText("Grupo · 2");
    expect(h.style.fontSize).toBe("11px");
    expect(h.style.textTransform).toBe("uppercase");
  });

  it("label: 13px sin mayúsculas, color secundario", () => {
    render(<SectionGroup label="Grupo" headerLevel="label">x</SectionGroup>);
    const h = screen.getByText("Grupo");
    expect(h.style.fontSize).toBe("13px");
    expect(h.style.textTransform).toBe("");
    expect(h.style.color).toBe("var(--text-secondary)");
  });
});
