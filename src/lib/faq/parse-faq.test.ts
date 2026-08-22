import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseFaq } from "./parse-faq";

const SAMPLE = `# Preguntas frecuentes

Intro que no se muestra.

## Cómo escribir una entrada acá

- Regla de edición que jamás debe renderizarse.

### ¿Pregunta dentro de la sección meta?

Tampoco debe aparecer.

## Primeros pasos

### ¿Cómo cargo un gasto?

Tocá el botón y listo.
Esta línea es del mismo párrafo.

Segundo párrafo.

- Paso uno
- Paso dos que se envuelve
  en dos líneas

Buscar: anotar, registrar

### ¿Otra pregunta?

Respuesta corta.

## Cuentas

### ¿Cómo creo una cuenta?

Así.
`;

describe("parseFaq", () => {
  it("parsea categorías, preguntas, párrafos, listas y keywords — y descarta la sección meta", () => {
    const entries = parseFaq(SAMPLE);

    expect(entries.map((e) => e.question)).toEqual(["¿Cómo cargo un gasto?", "¿Otra pregunta?", "¿Cómo creo una cuenta?"]);
    expect(entries[0]!.category).toBe("Primeros pasos");
    expect(entries[2]!.category).toBe("Cuentas");

    expect(entries[0]!.blocks).toEqual([
      { type: "p", text: "Tocá el botón y listo. Esta línea es del mismo párrafo." },
      { type: "p", text: "Segundo párrafo." },
      { type: "list", items: ["Paso uno", "Paso dos que se envuelve en dos líneas"] },
    ]);
    expect(entries[0]!.keywords).toEqual(["anotar", "registrar"]);
    expect(entries[0]!.id).toBe("como-cargo-un-gasto");
  });

  it("el FAQ.md real del repo parsea sin entradas vacías y con keywords en todas", async () => {
    const raw = await readFile(path.join(process.cwd(), "FAQ.md"), "utf8");
    const entries = parseFaq(raw);

    expect(entries.length).toBeGreaterThanOrEqual(15);
    for (const entry of entries) {
      expect(entry.blocks.length, `«${entry.question}» sin cuerpo`).toBeGreaterThan(0);
      expect(entry.keywords.length, `«${entry.question}» sin línea Buscar:`).toBeGreaterThan(0);
      expect(entry.category).not.toBe("Cómo escribir una entrada acá");
    }
    // Las reglas de edición jamás llegan a la app.
    expect(entries.some((e) => e.question.includes("sección meta"))).toBe(false);
  });
});
