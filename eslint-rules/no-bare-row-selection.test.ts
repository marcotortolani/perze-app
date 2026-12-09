import { RuleTester, type Rule } from "eslint";
import { describe, it } from "vitest";
import rule from "./no-bare-row-selection.mjs";

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
  languageOptions: { ecmaVersion: 2022, sourceType: "module", parserOptions: { ecmaFeatures: { jsx: true } } },
});

tester.run("no-bare-row-selection", rule as unknown as Rule.RuleModule, {
  valid: [
    // Facturación (arreglado): utility con sangrado.
    { code: `const a = <div className={id === activeId ? "row-selected-bleed" : undefined} />;` },
    // Clase suelta pero junto a la utility en el mismo className.
    { code: `const a = <div className="row-selected-bleed bg-selection-surface" />;` },
    // Movimientos / Historial: objeto con marginInline/left + paddingInline.
    {
      code: `const a = <div style={{ left: -12, paddingInline: 12, ...(on ? { background: "var(--selection-surface)", boxShadow: "x", borderRadius: "var(--radius-card)" } : null) }} />;`,
    },
    // Fila con padding propio (admin/users): el objeto de selección se esparce en un style con padding.
    {
      code: `const sel = { background: "var(--selection-surface)", borderRadius: "var(--radius-card)" };
             const a = <button style={{ padding: "0 12px", ...sel }} />;`,
    },
    // Pills (no son filas): fondo condicional, no un literal.
    { code: `const a = <div style={{ background: active ? "var(--selection-surface)" : "var(--surface-2)" }} />;` },
    // Una clase que no es de selección.
    { code: `const a = <div className="rounded-card bg-surface-2" />;` },
  ],
  invalid: [
    // El wrapper de Facturación antes del fix.
    {
      code: `const a = <div className={i.id === activeId ? "rounded-card bg-selection-surface" : undefined} />;`,
      errors: [{ messageId: "bareClass" }],
    },
    { code: "const a = <div className={`flex bg-selection-surface`} />;", errors: [{ messageId: "bareClass" }] },
    // Objeto style con resalte y sin ningún inset horizontal.
    {
      code: `const a = <div style={{ background: "var(--selection-surface)", borderRadius: "var(--radius-card)" }} />;`,
      errors: [{ messageId: "bareStyle" }],
    },
    {
      code: `const a = <div style={{ display: "flex", ...(on ? { background: "var(--selection-surface)", borderRadius: "var(--radius-card)" } : null) }} />;`,
      errors: [{ messageId: "bareStyle" }],
    },
  ],
});
