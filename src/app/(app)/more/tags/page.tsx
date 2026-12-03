"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, Input, ListRow, Sheet, Skeleton, usePageHeader } from "@/design-system";
import { useCurrentHousehold } from "@/hooks/use-current-household";
import { useInvalidatePayees, usePayees } from "@/hooks/use-payees";
import { useInvalidateTags, useTags } from "@/hooks/use-tags";
import { showUndoToast } from "@/lib/undo-toast";
import { payeesRepo } from "@/lib/repos/payees-repo";
import { tagsRepo } from "@/lib/repos/tags-repo";

type Kind = "tag" | "payee";
type EditingItem = { kind: Kind; id: string | null; name: string };

/** K6 — tags y comercios: crear, renombrar, borrar. Catálogos de bajo volumen, sin estado vacío especial. */
export default function TagsAndPayeesPage() {
  const t = useTranslations();
  const router = useRouter();
  const { data: household } = useCurrentHousehold();
  const { data: tags } = useTags(household?.id);
  const { data: payees } = usePayees(household?.id);
  const invalidateTags = useInvalidateTags(household?.id);
  const invalidatePayees = useInvalidatePayees(household?.id);
  const [editing, setEditing] = useState<EditingItem | null>(null);
  const [saving, setSaving] = useState(false);
  usePageHeader({ title: t("tagsPayeesPage.title"), onBack: () => router.back(), backLabel: t("ds.appHeader.back") });

  if (!household || !tags || !payees) return <Skeleton height={280} style={{ marginTop: 16 }} />;

  const handleSave = async () => {
    if (!editing || !editing.name.trim() || saving) return;
    setSaving(true);
    try {
      if (editing.kind === "tag") {
        if (editing.id) await tagsRepo.rename(editing.id, editing.name.trim());
        else await tagsRepo.create(household.id, editing.name.trim());
        invalidateTags();
      } else {
        if (editing.id) await payeesRepo.update(editing.id, { name: editing.name.trim() });
        else await payeesRepo.create({ householdId: household.id, name: editing.name.trim(), defaultCategoryId: null, defaultAccountId: null, logoUrl: null, aliases: [] });
        invalidatePayees();
      }
      setEditing(null);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editing?.id || saving) return;
    setSaving(true);
    try {
      // #050 — tags y comercios no tienen `archived_at`: se borran de verdad
      // y Deshacer vuelve a insertar la misma fila (mismo id).
      if (editing.kind === "tag") {
        const tag = tags.find((x) => x.id === editing.id);
        await tagsRepo.remove(editing.id);
        invalidateTags();
        if (tag) {
          showUndoToast(t("tagsPayeesPage.tagDeleted", { name: tag.name }), t("tagsPayeesPage.undo"), async () => {
            await tagsRepo.restore(tag);
            invalidateTags();
          }, t("common.undoFailed"));
        }
      } else {
        const payee = payees.find((x) => x.id === editing.id);
        await payeesRepo.remove(editing.id);
        invalidatePayees();
        if (payee) {
          showUndoToast(t("tagsPayeesPage.payeeDeleted", { name: payee.name }), t("tagsPayeesPage.undo"), async () => {
            await payeesRepo.restore(payee);
            invalidatePayees();
          }, t("common.undoFailed"));
        }
      }
      setEditing(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      {/* `lg`+: tags a la izquierda, comercios a la derecha — dos listas
          independientes en vez de una sola columna estirada. */}
      <div className="grid grid-cols-1 lg:grid-cols-2" style={{ paddingTop: 12, gap: 20, paddingBottom: 24 }}>
        <section>
          <div className="t-caption" style={{ color: "var(--text-muted)", marginBottom: 4 }}>{t("tagsPayeesPage.tags")}</div>
          {tags.map((tag) => (
            <ListRow key={tag.id} icon="tag" label={tag.name} onClick={() => setEditing({ kind: "tag", id: tag.id, name: tag.name })} />
          ))}
          <ListRow icon="plus" label={t("tagsPayeesPage.addTag")} variant="action" onClick={() => setEditing({ kind: "tag", id: null, name: "" })} />
        </section>

        <section>
          <div className="t-caption" style={{ color: "var(--text-muted)", marginBottom: 4 }}>{t("tagsPayeesPage.payees")}</div>
          {payees.map((payee) => (
            <ListRow key={payee.id} icon="storefront" label={payee.name} onClick={() => setEditing({ kind: "payee", id: payee.id, name: payee.name })} />
          ))}
          <ListRow icon="plus" label={t("tagsPayeesPage.addPayee")} variant="action" onClick={() => setEditing({ kind: "payee", id: null, name: "" })} />
        </section>
      </div>

      {/* Sin `height` fijo: 240/320 quedaban al límite (o por debajo) de lo
          que el formulario real mide apenas el título envuelve a dos
          líneas o el dispositivo tiene safe-area — forzaba un scroll
          interno en un sheet que se ve chico. El default `"auto"` de
          `Sheet` crece con el contenido hasta 80dvh, que es el patrón que
          el propio componente documenta como el correcto. */}
      <Sheet
        open={editing !== null}
        title={t(editing?.id ? "tagsPayeesPage.editTitle" : "tagsPayeesPage.newTitle")}
        onClose={() => setEditing(null)}
      >
        {editing ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <Input label={t("tagsPayeesPage.name")} value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} autoFocus />
            <Button disabled={!editing.name.trim() || saving} onClick={handleSave}>
              {t("common.save")}
            </Button>
            {editing.id ? (
              <Button variant="danger" disabled={saving} onClick={handleDelete}>
                {t("common.delete")}
              </Button>
            ) : null}
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}
