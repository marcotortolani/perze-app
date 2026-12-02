import { getMessages } from "next-intl/server";
import {
  pickMessages,
  SEGMENT_MESSAGES,
  type MessageSegment,
} from "@/i18n/segment-messages";
import { SegmentIntlMerge } from "./segment-intl-merge";

/**
 * PERF-04 — suma al provider raíz los mensajes propios de un segmento de
 * ruta (`SEGMENT_MESSAGES`). Server component: `getMessages()` lee el
 * catálogo completo acá y solo viaja al cliente el `pick` del segmento.
 */
export async function SegmentIntlProvider({
  segment,
  children,
}: {
  segment: Exclude<MessageSegment, "root">;
  children: React.ReactNode;
}) {
  const messages = await getMessages();

  return (
    <SegmentIntlMerge
      segment={segment}
      messages={pickMessages(messages, SEGMENT_MESSAGES[segment])}
    >
      {children}
    </SegmentIntlMerge>
  );
}
