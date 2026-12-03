"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { Input, ListRow, SelectableRow, Sheet } from "@/design-system";
import { findExistingTagByName } from "@/features/capture/create-tag";
import type { TagRow } from "@/lib/db/schema";
import { normalize } from "@/lib/search/rank";

export interface ClientPickerSheetProps {
  open: boolean;
  onClose: () => void;
  /** El cliente de una factura es un tag del hogar. */
  tags: readonly TagRow[];
  selectedId: string | null;
  /** `null` = sin cliente (un borrador puede quedar así). */
  onSelect: (id: string | null) => void;
  /** Crea el tag en el momento, desde el alta; devuelve el tag creado para elegirlo. */
  onCreate: (name: string) => Promise<TagRow>;
}

/** M2 — el cliente es un tag: se elige de la lista o se crea ahí mismo escribiendo el nombre. */
export function ClientPickerSheet({ open, onClose, tags, selectedId, onSelect, onCreate }: ClientPickerSheetProps) {
  const t = useTranslations();
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);

  const needle = normalize(query);
  const visible = needle === "" ? tags : tags.filter((tag) => normalize(tag.name).includes(needle));
  const canCreate = query.trim() !== "" && findExistingTagByName(query, [...tags]) === undefined;

  const close = () => {
    setQuery("");
    onClose();
  };
  const choose = (id: string | null) => {
    onSelect(id);
    close();
  };
  const create = async () => {
    if (!canCreate || creating) return;
    setCreating(true);
    try {
      const created = await onCreate(query.trim());
      choose(created.id);
    } catch {
      toast.error(t("invoicing.form.saveFailed"));
    } finally {
      setCreating(false);
    }
  };

  return (
    <Sheet open={open} title={t("invoicing.form.rows.clientSheetTitle")} onClose={close} height={520}>
      <div className="flex flex-col gap-3">
        <Input label={t("invoicing.form.rows.client")} placeholder={t("invoicing.form.rows.clientSearch")} value={query} onChange={(e) => setQuery(e.target.value)} />
        {canCreate ? <ListRow icon="plus" variant="action" label={t("invoicing.form.rows.clientCreate", { name: query.trim() })} disabled={creating} onClick={() => void create()} /> : null}
        {tags.length === 0 && !canCreate ? <p className="t-body text-text-secondary">{t("invoicing.form.rows.clientEmpty")}</p> : null}
        <div role="radiogroup" aria-label={t("invoicing.form.rows.clientSheetTitle")} className="flex flex-col gap-1">
          {selectedId !== null ? <SelectableRow label={t("invoicing.form.rows.clientNone")} selected={false} onChange={() => choose(null)} /> : null}
          {visible.map((tag) => (
            <SelectableRow key={tag.id} label={tag.name} selected={tag.id === selectedId} onChange={() => choose(tag.id)} />
          ))}
        </div>
      </div>
    </Sheet>
  );
}
