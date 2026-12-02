import { getMessages } from "next-intl/server";
import { SegmentIntlMerge } from "@/components/segment-intl-merge";

/**
 * PERF-04 — el showcase de `/dev/components` usa casi todo el catálogo, así
 * que acá sí viaja entero (solo en desarrollo: en producción estas rutas
 * dan `notFound()` y no hace falta nada).
 */
export default async function DevLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (process.env.NODE_ENV === "production") return children;
  const messages = await getMessages();
  return (
    <SegmentIntlMerge segment="dev" messages={messages}>
      {children}
    </SegmentIntlMerge>
  );
}
