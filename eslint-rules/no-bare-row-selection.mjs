// Fila seleccionada de una lista (docs/02-design-system.md § "Fila seleccionada de una lista"): una fila sin
// padding horizontal propio (`ListRow`, `TransactionRow`) que pinta `--selection-surface` sin sangrar deja el
// texto pegado al borde del resalte. Ya pasó en Movimientos (v0.19), Historial (v0.30.17) y Facturación (v0.58).
//
// Dos casos, ambos solo en archivos de pantalla (`src/app/**`, vía `files` en `eslint.config.mjs`):
//  1. un `className` con `bg-selection-surface` y sin `row-selected-bleed`;
//  2. un objeto `style` con `background: "var(--selection-surface)"` + `borderRadius: "var(--radius-card)"` y sin
//     ningún inset horizontal (margin/padding/left). Un objeto suelto (p. ej. `const selectionStyle = {…}` que
//     luego se esparce) se evalúa contra el objeto `style` que lo contiene; si no hay, se omite.

const CLASS_TOKEN = "bg-selection-surface";
const BLEED_CLASS = "row-selected-bleed";
const INSET_KEYS = new Set(["marginInline", "marginLeft", "marginRight", "paddingInline", "paddingLeft", "paddingRight", "padding", "left", "right"]);

const keyName = (prop) => (prop.type === "Property" && !prop.computed ? (prop.key.name ?? prop.key.value) : undefined);
const stringValue = (prop) => (prop.value.type === "Literal" && typeof prop.value.value === "string" ? prop.value.value : undefined);

/** Sube por condicionales/spreads hasta el objeto que contiene al de la selección; `self` si ya es el `style`. */
function styleContainer(node) {
  let cur = node;
  while (cur.parent) {
    const p = cur.parent;
    if (p.type === "JSXExpressionContainer") return node;
    if (p.type === "ObjectExpression") return p;
    if (!["ConditionalExpression", "LogicalExpression", "SpreadElement", "Property"].includes(p.type)) return null;
    cur = p;
  }
  return null;
}

const noBareRowSelection = {
  meta: {
    type: "problem",
    docs: {
      description: "Advierte cuando una fila seleccionada pinta --selection-surface sin sangrar (docs/02-design-system.md § Fila seleccionada de una lista).",
    },
    schema: [],
    messages: {
      bareClass: "`bg-selection-surface` suelto deja el texto pegado al borde del resalte. Usá `row-selected-bleed` (y `scroll-bleed-x` en el scroller): el resalte sangra y el contenido no se mueve.",
      bareStyle: "Resalte de fila (`--selection-surface` + `--radius-card`) sin sangrado: agregá `marginInline` negativo + `paddingInline` (SELECTION_BLEED) o usá `row-selected-bleed`.",
    },
  },
  create(context) {
    const checkClass = (node, text) => {
      if (!text.includes(CLASS_TOKEN)) return;
      const attr = context.sourceCode.getAncestors(node).findLast((a) => a.type === "JSXAttribute");
      if (!attr || attr.name.name !== "className") return;
      if (context.sourceCode.getText(attr).includes(BLEED_CLASS)) return;
      context.report({ node, messageId: "bareClass" });
    };
    return {
      Literal(node) {
        if (typeof node.value === "string") checkClass(node, node.value);
      },
      TemplateElement(node) {
        checkClass(node, node.value.raw);
      },
      ObjectExpression(node) {
        const props = node.properties;
        const hasBg = props.some((p) => keyName(p) === "background" && stringValue(p) === "var(--selection-surface)");
        const hasRadius = props.some((p) => keyName(p) === "borderRadius" && stringValue(p) === "var(--radius-card)");
        if (!hasBg || !hasRadius) return;
        const container = styleContainer(node);
        if (!container) return;
        const hasInset = [...container.properties, ...props].some((p) => INSET_KEYS.has(keyName(p) ?? ""));
        if (!hasInset) context.report({ node, messageId: "bareStyle" });
      },
    };
  },
};

export default noBareRowSelection;
