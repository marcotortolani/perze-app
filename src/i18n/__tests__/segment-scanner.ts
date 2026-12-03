/**
 * Escáner estático de claves de i18n para `segment-messages.test.ts`
 * (PERF-04). Vive aparte, sin sufijo `.test`, para que vitest no lo corra
 * como suite y para poder reutilizarlo desde scripts de diagnóstico.
 *
 * Usa la API de TypeScript (AST), no regex: `schema.ts` y `client.ts`
 * mencionan `accounts.visibility` en comentarios y un regex los contaría.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, dirname, relative, resolve } from "node:path";
import ts from "typescript";
import es from "../../../messages/es.json";

export const REPO_ROOT = resolve(__dirname, "../../..");
const SRC = join(REPO_ROOT, "src");

const SEGMENT_MAP_FILE = join(SRC, "i18n/segment-messages.ts");

const CATALOG = es as Record<string, unknown>;
const TOP_LEVEL = new Set(Object.keys(CATALOG));

/** ¿Existe `a.b.c` en el catálogo ES (hoja o rama)? */
export function pathExists(path: string): boolean {
  let node: unknown = CATALOG;
  for (const part of path.split(".")) {
    if (typeof node !== "object" || node === null) return false;
    node = (node as Record<string, unknown>)[part];
    if (node === undefined) return false;
  }
  return true;
}

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules") continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

const isSource = (f: string) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f);

// --- Entradas por segmento -------------------------------------------------

const ROUTE_FILE =
  /\/(page|layout|template|loading|error|not-found|default)\.tsx$/;

export type ScannedSegment = "root" | "onboarding" | "app" | "invoices";

export function segmentEntries(segment: ScannedSegment): string[] {
  const appDir = join(SRC, "app");
  const all = walk(appDir).filter(isSource);
  const rel = (f: string) => relative(appDir, f).split("\\").join("/");

  if (segment === "onboarding") {
    return all.filter((f) => rel(f).startsWith("onboarding/"));
  }
  if (segment === "app") {
    return all.filter((f) => rel(f).startsWith("(app)/"));
  }
  if (segment === "invoices") {
    return all.filter((f) => rel(f).startsWith("invoices/"));
  }
  const excluded = ["(app)/", "onboarding/", "invoices/", "dev/", "api/"];
  const routes = all.filter((f) => {
    const r = rel(f);
    if (excluded.some((p) => r.startsWith(p))) return false;
    return (
      ROUTE_FILE.test("/" + r) || /^(error|not-found|global-error)\.tsx$/.test(r)
    );
  });
  return [join(SRC, "components/providers.tsx"), ...routes];
}

// --- Cierre de imports -----------------------------------------------------

function parse(file: string): ts.SourceFile {
  return ts.createSourceFile(
    file,
    readFileSync(file, "utf-8"),
    ts.ScriptTarget.Latest,
    true,
    file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
}

function resolveModule(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = join(SRC, spec.slice(2));
  else if (spec.startsWith(".")) base = resolve(dirname(from), spec);
  else return null;
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    join(base, "index.ts"),
    join(base, "index.tsx"),
  ];
  return (
    candidates.find(
      (c) => existsSync(c) && statSync(c).isFile() && isSource(c),
    ) ?? null
  );
}

function importSpecifiers(sf: ts.SourceFile): string[] {
  const specs: string[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      if (!node.importClause?.isTypeOnly) specs.push(node.moduleSpecifier.text);
    } else if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      if (!node.isTypeOnly) specs.push(node.moduleSpecifier.text);
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword
    ) {
      const arg = node.arguments[0];
      if (arg && ts.isStringLiteralLike(arg)) specs.push(arg.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return specs;
}

export function importClosure(entries: string[]): Set<string> {
  const seen = new Set<string>();
  const queue = [...entries];
  while (queue.length > 0) {
    const file = queue.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const spec of importSpecifiers(parse(file))) {
      const target = resolveModule(file, spec);
      if (target && !seen.has(target)) queue.push(target);
    }
  }
  return seen;
}

// --- Claves requeridas por archivo ----------------------------------------

/**
 * Rutas de mensajes que un archivo pide. Un literal `ns.a.b` pide esa ruta (y
 * si es una rama, todo su subárbol); un template `ns.a.${x}` pide `ns.a`;
 * `useTranslations("ns")` pide `ns`. Un literal sin punto (`"accounts"`) NO
 * cuenta: una clave de `t()` siempre es una hoja y los nombres sueltos
 * coinciden con tablas de Dexie, ids de tab, etc.
 *
 * Punto ciego conocido: `as Parameters<typeof t>[0]` deja entrar una clave no
 * literal. Los usos actuales salen de literales del repo (se escanean igual).
 */
export function requiredPaths(file: string): Set<string> {
  const out = new Set<string>();
  const add = (path: string, allowBare: boolean) => {
    const clean = path.replace(/\.+$/, "");
    if (!clean) return;
    const [ns] = clean.split(".");
    if (!ns || !TOP_LEVEL.has(ns)) return;
    if (!allowBare && !clean.includes(".")) return;
    if (pathExists(clean)) out.add(clean);
  };

  const visit = (node: ts.Node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      add(node.text, false);
    } else if (ts.isTemplateExpression(node)) {
      const head = node.head.text;
      const cut = head.lastIndexOf(".");
      // Sin ningún punto en el head no hay namespace identificable.
      if (cut > 0) add(head.slice(0, cut), true);
    } else if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const name = node.expression.text;
      if (name === "useTranslations" || name === "getTranslations") {
        const arg = node.arguments[0];
        if (arg && ts.isStringLiteralLike(arg)) add(arg.text, true);
        else if (arg && ts.isObjectLiteralExpression(arg)) {
          for (const prop of arg.properties) {
            if (
              ts.isPropertyAssignment(prop) &&
              ts.isIdentifier(prop.name) &&
              prop.name.text === "namespace" &&
              ts.isStringLiteralLike(prop.initializer)
            ) {
              add(prop.initializer.text, true);
            }
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(parse(file));
  return out;
}

/** Para cada ruta requerida, los archivos del cierre que la piden. */
export function requiredBySegment(files: Set<string>): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const file of files) {
    // El propio mapa son literales de rutas: no son uso, y contarlos sería circular.
    if (file === SEGMENT_MAP_FILE) continue;
    for (const path of requiredPaths(file)) {
      const list = out.get(path) ?? [];
      list.push(relative(REPO_ROOT, file));
      out.set(path, list);
    }
  }
  return out;
}
