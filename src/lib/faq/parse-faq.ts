/**
 * Parser de `FAQ.md` — espejo de `parse-public-changelog.ts`: parser de
 * línea sobre un formato fijo y documentado en el propio archivo, no un
 * parser de Markdown genérico. `## ` es una categoría, `### ` abre una
 * pregunta, el cuerpo son párrafos y listas con `- `, y una línea
 * `Buscar: ...` aporta palabras clave invisibles para el buscador.
 */

export type FaqBlock = { type: "p"; text: string } | { type: "list"; items: string[] };

export interface FaqEntry {
  /** Slug estable derivado de la pregunta — key de React y ancla de futuro deep-link. */
  id: string;
  category: string;
  question: string;
  blocks: FaqBlock[];
  /** Sinónimos/regionalismos de la línea `Buscar:` — puntúan en la búsqueda, nunca se muestran. */
  keywords: string[];
}

/** Encabezados de `## ` que son instrucciones para quien EDITA el archivo, no contenido — mismo mecanismo que `CHANGELOG-PUBLIC.md`. */
const META_HEADINGS = new Set(["Cómo escribir una entrada acá"]);

const KEYWORDS_PREFIX = /^Buscar:\s*(.+)$/;

function slugify(question: string): string {
  return question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function parseFaq(markdown: string): FaqEntry[] {
  const lines = markdown.split("\n");
  const entries: FaqEntry[] = [];
  let category: string | null = null;
  let current: FaqEntry | null = null;
  let paragraphBuffer: string[] = [];
  let listBuffer: string[] = [];

  const flushParagraph = () => {
    if (paragraphBuffer.length > 0 && current) {
      current.blocks.push({ type: "p", text: paragraphBuffer.join(" ") });
    }
    paragraphBuffer = [];
  };
  const flushList = () => {
    if (listBuffer.length > 0 && current) {
      current.blocks.push({ type: "list", items: listBuffer });
    }
    listBuffer = [];
  };

  for (const line of lines) {
    const categoryMatch = line.match(/^##\s+(.+)$/);
    if (categoryMatch && !line.startsWith("###")) {
      flushParagraph();
      flushList();
      const heading = categoryMatch[1]!.trim();
      category = META_HEADINGS.has(heading) ? null : heading;
      current = null;
      continue;
    }

    const questionMatch = line.match(/^###\s+(.+)$/);
    if (questionMatch) {
      flushParagraph();
      flushList();
      if (category === null) {
        // Pregunta dentro de una sección meta (o antes de la primera
        // categoría): no es contenido para la app.
        current = null;
        continue;
      }
      const question = questionMatch[1]!.trim();
      current = { id: slugify(question), category, question, blocks: [], keywords: [] };
      entries.push(current);
      continue;
    }

    if (!current) continue;

    const keywordsMatch = line.match(KEYWORDS_PREFIX);
    if (keywordsMatch) {
      flushParagraph();
      flushList();
      current.keywords.push(
        ...keywordsMatch[1]!
          .split(",")
          .map((k) => k.trim())
          .filter(Boolean)
      );
      continue;
    }

    const itemMatch = line.match(/^-\s+(.+)$/);
    if (itemMatch) {
      flushParagraph();
      listBuffer.push(itemMatch[1]!.trim());
      continue;
    }

    const text = line.trim();
    if (!text) {
      flushParagraph();
      flushList();
      continue;
    }

    // Línea con contenido, sin marcador: o es la continuación indentada del
    // último ítem de la lista activa (los ítems se envuelven a ~96
    // columnas), o es prosa de párrafo.
    if (listBuffer.length > 0 && /^\s/.test(line)) {
      listBuffer[listBuffer.length - 1] = `${listBuffer[listBuffer.length - 1]} ${text}`;
      continue;
    }
    flushList();
    paragraphBuffer.push(text);
  }
  flushParagraph();
  flushList();

  return entries;
}
