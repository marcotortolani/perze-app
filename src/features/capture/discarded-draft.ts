import { createDiscardedDraftSlot } from "@/lib/discarded-draft";
import type { CaptureDraft } from "@/stores/capture-draft-store";

/** #129 — borrador de la captura recién descartado (ver `createDiscardedDraftSlot`). */
const slot = createDiscardedDraftSlot<CaptureDraft>();

export const stashDiscardedDraft = slot.stash;
export const peekDiscardedDraft = slot.peek;
export const clearDiscardedDraft = slot.clear;
