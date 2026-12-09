import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import noExcessPrimaryFill from "./eslint-rules/no-excess-primary-fill.mjs";
import noBareRowSelection from "./eslint-rules/no-bare-row-selection.mjs";

// Plugin local con las reglas propias: flat config exige la misma instancia en cada bloque que lo use.
const perzeTokens = { rules: { "no-excess-primary-fill": noExcessPrimaryFill, "no-bare-row-selection": noBareRowSelection } };

// C10 — `INVOICE_OP` salta la guarda de movimientos generados por una factura (`transactions-repo.ts`). Importarlo
// desde una pantalla o un hook anularía la garantía: solo `invoices-repo.ts` (y los tests) lo usan.
const INVOICE_OP_PATTERN = {
  group: ["**/transactions-repo"],
  importNames: ["INVOICE_OP"],
  message: "INVOICE_OP solo se importa desde src/lib/repos/invoices-repo.ts: salta la guarda de movimientos generados por una factura (C10).",
};

const DND_KIT_PATTERN = {
  group: ["@dnd-kit/*", "@dnd-kit"],
  message: "@dnd-kit solo se importa desde src/features/home/edit/** — ver el comentario sobre lazy-load en HomeBlocksLayout.tsx.",
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // MVP anterior, archivado como referencia histórica — no se mantiene.
    // Ver docs/perze-plan-redesign-first-5-blocks.md.
    "src/app-old/**",
    // Paquete de diseño de origen (wireframes, alta fidelidad, design
    // system a portar) — no es código de la app, ver README.md.
    "perze-design/**",
    // Mismo criterio para `docs/`: además de los documentos, ahí viven el
    // bundle del design system y la biblioteca de componentes de origen
    // (`docs/library/perze-v2.jsx`, `docs/design/*.js`) — código
    // versionado como REFERENCIA, que se porta a mano y no se mantiene.
    // Estaban dando 16 errores que no se iban a arreglar nunca, y eso
    // dejaba `pnpm lint` en rojo permanente: un comando que siempre falla
    // no avisa de nada, que es peor que no tenerlo.
    "docs/**",
    // Service worker compilado por Serwist — build output, no fuente.
    "public/sw.js",
  ]),
  {
    // Guardarraíl de i18n: ningún texto de UI hardcodeado en JSX — todo
    // pasa por next-intl (`useTranslations`/`getTranslations`), ver
    // CLAUDE.md § i18n. `/dev/*` es la referencia visual del design
    // system, en español a propósito (docs/01-arquitectura-datos.md) —
    // excluida junto con tests y e2e, que aseran contra copy fijo.
    // `src/emails/auth/**` son las plantillas de Auth de Supabase: van en
    // español fijo a propósito (el Dashboard tiene una sola plantilla por
    // tipo, sin noción de locale — ver `src/emails/auth/copy.ts`), así
    // que no aplica el guardarraíl de next-intl. `global-error.tsx` es la
    // única pantalla real de la app sin next-intl: reemplaza el layout
    // raíz entero (Providers/IntlBoundary incluidos) cuando ESE layout es
    // el que falló, así que no puede depender de un locale que nunca
    // llegó a montarse.
    ignores: ["src/app/dev/**", "e2e/**", "**/*.test.{ts,tsx}", "src/emails/auth/**", "src/app/global-error.tsx"],
    rules: {
      "react/jsx-no-literals": [
        "error",
        {
          // Solo texto hijo de JSX (`<span>Hola</span>`) — los props
          // (aria-label, placeholder) ya no tienen default hardcodeado
          // desde la migración a next-intl (ver Fase 1 del plan de i18n)
          // y no vale la pena chequearlos acá.
          noAttributeStrings: false,
          // Símbolos/puntuación que aparecen sueltos en JSX y no son
          // texto traducible.
          allowedStrings: ["·", "→", "↑", "↓", "−", "%", "—", "…", "+", "×", "÷", "•", "✓", "PERZE"],
        },
      ],
    },
  },
  {
    // El editor de reordenamiento del home (`@dnd-kit`, ~38 kB gzip) solo
    // se carga en desktop, vía `dynamic(..., { ssr: false })` en
    // `HomeBlocksLayout.tsx` — un import descuidado de `@dnd-kit` en
    // cualquier otro archivo del home (o de cualquier bloque) haría que
    // el bundler lo siga y el chunk termine llegando a mobile igual.
    files: ["src/**/*.{ts,tsx}"],
    // `invoices-repo.ts` es el único que usa `INVOICE_OP` (y `transactions-repo.ts` lo define): sus
    // restricciones de abajo no aplican a esos dos archivos.
    ignores: ["src/features/home/edit/**", "**/*.test.{ts,tsx}", "src/lib/repos/invoices-repo.ts", "src/lib/repos/transactions-repo.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [DND_KIT_PATTERN, INVOICE_OP_PATTERN] }],
    },
  },
  {
    // `src/features/home/edit/**` sí importa @dnd-kit, pero `INVOICE_OP` sigue prohibido ahí.
    files: ["src/features/home/edit/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [INVOICE_OP_PATTERN] }],
    },
  },
  {
    // CON-27: presupuesto de ruido — un solo `--primary-fill` visible por
    // pantalla. Solo aplica a archivos de pantalla, nunca a
    // `src/design-system/**`, donde el token es la implementación legítima
    // del componente (Switch, SegmentedControl/Chip de identidad, Button
    // primary, UndoToast) y no una segunda marca en la misma pantalla.
    files: ["src/app/**/page.tsx"],
    ignores: ["src/app/dev/**"],
    plugins: { "perze-tokens": perzeTokens },
    rules: {
      "perze-tokens/no-excess-primary-fill": "warn",
    },
  },
  {
    // Fila seleccionada de una lista: el resalte sangra y el contenido no se mueve
    // (docs/02-design-system.md § "Fila seleccionada de una lista"). Arranca en `warn`.
    files: ["src/app/**/*.tsx"],
    ignores: ["src/app/dev/**", "**/*.test.{ts,tsx}"],
    plugins: { "perze-tokens": perzeTokens },
    rules: {
      "perze-tokens/no-bare-row-selection": "warn",
    },
  },
]);

export default eslintConfig;
