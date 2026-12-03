"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button, Input, ListRow, SelectableRow, Sheet } from "@/design-system";
import type { InvoicePartnerRow } from "@/lib/db/schema";
import { InvoicePartnerError, invoicePartnersRepo } from "@/lib/repos/invoice-partners-repo";
import { showUndoToast } from "@/lib/undo-toast";

export interface PartnerPickerProps {
  householdId: string;
  userId: string;
  /** Socios vivos y no archivados: un archivado no se ofrece, pero sus facturas lo siguen mostrando. */
  partners: readonly InvoicePartnerRow[];
  /** El socio de la factura, aunque esté archivado (la fila lo sigue nombrando). */
  selected: InvoicePartnerRow | undefined;
  onSelect: (partner: InvoicePartnerRow) => void;
  /** Se archivó un socio: si era el elegido, el formulario lo suelta. */
  onArchived: (partnerId: string) => void;
  /** Se creó, archivó o desarchivó un socio: refrescar las queries. */
  onChanged: () => void;
}

/**
 * M2 — la fila "Socio" y su sheet: elegir, crear y archivar. Archivar se bloquea si al socio se le debe algo
 * o tiene facturas sin cobrar, y el mensaje propone la salida ("Pagale lo pendiente a {socio} primero"). Con
 * saldo 0 se archiva con toast y Deshacer: reversible, no confirmable.
 */
export function PartnerPicker({ householdId, userId, partners, selected, onSelect, onArchived, onChanged }: PartnerPickerProps) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const explain = (e: unknown, partnerName?: string): string =>
    e instanceof InvoicePartnerError ? t(`invoicing.errors.${e.code}`, { name: e.partnerName ?? partnerName ?? "" }) : t("invoicing.form.saveFailed");

  const create = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const partner = await invoicePartnersRepo.create({ householdId, name, createdBy: userId });
      onChanged();
      setName("");
      onSelect(partner);
      setOpen(false);
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  };

  const archive = async (partner: InvoicePartnerRow) => {
    setError(null);
    try {
      await invoicePartnersRepo.archive(partner.id);
      onChanged();
      onArchived(partner.id);
      showUndoToast(
        t("invoicing.form.partner.archived", { name: partner.name }),
        t("common.undo"),
        async () => {
          await invoicePartnersRepo.unarchive(partner.id);
          onChanged();
        },
        t("common.undoFailed")
      );
    } catch (e) {
      setError(explain(e, partner.name));
    }
  };

  return (
    <>
      <ListRow label={t("invoicing.form.partner.row")} value={selected ? selected.name : t("invoicing.form.partner.choose")} variant="value" chevron onClick={() => setOpen(true)} />
      <Sheet open={open} title={t("invoicing.form.partner.sheetTitle")} onClose={() => setOpen(false)} height={520}>
        <div className="flex flex-col gap-3">
          {partners.length === 0 ? <p className="t-body text-text-secondary">{t("invoicing.form.partner.empty")}</p> : null}
          <div role="radiogroup" aria-label={t("invoicing.form.partner.sheetTitle")} className="flex flex-col gap-1">
            {partners.map((partner) => (
              <div key={partner.id} className="flex items-center gap-1">
                <div className="min-w-0 flex-1">
                  <SelectableRow
                    label={partner.name}
                    selected={partner.id === selected?.id}
                    onChange={() => {
                      onSelect(partner);
                      setOpen(false);
                    }}
                  />
                </div>
                <Button variant="ghost" size="sm" fullWidth={false} aria-label={t("invoicing.form.partner.archiveFor", { name: partner.name })} onClick={() => void archive(partner)}>
                  {t("invoicing.form.partner.archive")}
                </Button>
              </div>
            ))}
          </div>
          {error ? (
            <p role="alert" className="t-label text-text-secondary">
              {error}
            </p>
          ) : null}
          <div className="flex flex-col gap-2 pt-2">
            <Input label={t("invoicing.form.partner.new")} placeholder={t("invoicing.form.partner.namePlaceholder")} value={name} onChange={(e) => setName(e.target.value)} />
            <Button variant="secondary" disabled={name.trim() === "" || busy} onClick={() => void create()}>
              {t("invoicing.form.partner.create")}
            </Button>
          </div>
        </div>
      </Sheet>
    </>
  );
}
