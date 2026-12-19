export type GuideFigureKind = "automation" | "trigger" | "action" | "body";

/**
 * Maqueta ilustrativa (SVG inline, sin texto ni imágenes externas) de cada
 * pantalla de Atajos de iOS. Es un esquema, no una captura: las capturas
 * reales las reemplazan después. El texto vive en `alt`, no en el dibujo.
 */
export function GuideFigure({ kind, alt }: { kind: GuideFigureKind; alt: string }) {
  const line = "var(--border)";
  const fill = "var(--surface-3)";
  const accent = "var(--primary-fill)";
  return (
    <svg role="img" aria-label={alt} viewBox="0 0 160 110" width="100%" style={{ maxWidth: 220, display: "block" }}>
      <title>{alt}</title>
      <rect x="40" y="2" width="80" height="106" rx="12" fill="var(--surface-2)" stroke={line} strokeWidth="1.5" />
      <rect x="68" y="7" width="24" height="4" rx="2" fill={line} />
      {kind === "automation" ? (
        <>
          <rect x="48" y="20" width="64" height="14" rx="4" fill={fill} />
          <circle cx="104" cy="27" r="5" fill={accent} />
          <rect x="48" y="40" width="64" height="14" rx="4" fill={fill} />
          <rect x="48" y="60" width="64" height="14" rx="4" fill={fill} />
        </>
      ) : null}
      {kind === "trigger" ? (
        <>
          <rect x="48" y="20" width="64" height="22" rx="6" fill={fill} />
          <rect x="54" y="26" width="30" height="10" rx="2" fill={line} />
          <rect x="48" y="48" width="64" height="14" rx="4" fill={fill} />
          <circle cx="56" cy="55" r="3" fill={accent} />
          <rect x="48" y="68" width="64" height="14" rx="4" fill={fill} />
          <circle cx="56" cy="75" r="3" fill={accent} />
          <rect x="52" y="92" width="56" height="10" rx="5" fill={accent} />
        </>
      ) : null}
      {kind === "action" ? (
        <>
          <rect x="48" y="20" width="64" height="14" rx="4" fill={accent} opacity="0.85" />
          <rect x="48" y="40" width="64" height="12" rx="4" fill={fill} />
          <rect x="48" y="56" width="30" height="12" rx="4" fill={fill} />
          <rect x="82" y="56" width="30" height="12" rx="4" fill={accent} opacity="0.6" />
          <rect x="48" y="72" width="64" height="12" rx="4" fill={fill} />
          <rect x="52" y="76" width="40" height="4" rx="2" fill={line} />
        </>
      ) : null}
      {kind === "body" ? (
        <>
          <rect x="48" y="20" width="64" height="12" rx="4" fill={fill} />
          <rect x="48" y="36" width="64" height="12" rx="4" fill={fill} />
          <rect x="52" y="40" width="18" height="4" rx="2" fill={line} />
          <rect x="82" y="40" width="26" height="4" rx="2" fill={accent} />
          <rect x="48" y="52" width="64" height="12" rx="4" fill={fill} />
          <rect x="52" y="56" width="18" height="4" rx="2" fill={line} />
          <rect x="82" y="56" width="26" height="4" rx="2" fill={accent} />
          <rect x="48" y="68" width="64" height="12" rx="4" fill={fill} />
          <rect x="52" y="72" width="18" height="4" rx="2" fill={line} />
          <rect x="82" y="72" width="26" height="4" rx="2" fill={accent} />
        </>
      ) : null}
    </svg>
  );
}
