import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseFaq } from "@/lib/faq/parse-faq";
import { FaqContent } from "./FaqContent";

/**
 * Server Component a propósito — mismo criterio que `../changelog/page.tsx`:
 * `FAQ.md` es un archivo del repo, no un dato de household, así que se lee
 * una vez en el servidor y se manda ya parseado. El render vive en
 * `FaqContent` ("use client") porque `usePageHeader` es un hook de cliente.
 */
export default async function FaqPage() {
  const raw = await readFile(path.join(process.cwd(), "FAQ.md"), "utf-8");
  const entries = parseFaq(raw);
  return <FaqContent entries={entries} />;
}
