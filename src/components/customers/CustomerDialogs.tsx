"use client";

import { useState, type ReactNode } from "react";
import { usePatchCustomer } from "@/hooks/usePatchCustomer";
import { useTranslation } from "@/lib/i18n/useTranslation";
import type { Customer } from "@/types";

/** Modal frame for a change to one customer: title, who it is, the field and the buttons. */
function CustomerDialog({
  customer, title, fieldLabel, confirmLabel, confirmDisabled, onConfirm, onClose, children,
}: {
  customer: Customer;
  title: string;
  fieldLabel: string;
  confirmLabel: string;
  confirmDisabled?: boolean;
  onConfirm: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="card p-5 w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-sm font-semibold mb-1">{title}</h3>
        <p className="text-xs text-gray-500 mb-3">
          {customer.name} ({customer.srcNo})
        </p>
        <label className="text-xs font-medium text-gray-500 block mb-1">{fieldLabel}</label>
        {children}
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="btn-secondary text-xs">
            {t("common.cancel")}
          </button>
          <button onClick={onConfirm} disabled={confirmDisabled} className="btn-primary text-xs disabled:opacity-40">
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Asks why a card is being disabled, then disables it. */
export function DisableCustomerDialog({ customer, onClose }: { customer: Customer; onClose: () => void }) {
  const { t } = useTranslation();
  const patchCustomer = usePatchCustomer();
  const [reason, setReason] = useState("");

  const handleConfirm = async () => {
    if (!reason.trim()) return;
    await patchCustomer(customer.srcNo, {
      disabled: true,
      disabledReason: reason.trim(),
      disabledAt: new Date().toISOString(),
    });
    onClose();
  };

  return (
    <CustomerDialog customer={customer} title={t("customers.disableCustomer")}
      fieldLabel={t("customers.disableReasonLabel")} confirmLabel={t("customers.disable")}
      confirmDisabled={!reason.trim()} onConfirm={handleConfirm} onClose={onClose}>
      <textarea
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder={t("customers.disableReasonPlaceholder")}
        className="input-field w-full mb-4"
        rows={3}
        autoFocus
      />
    </CustomerDialog>
  );
}

/** Edits a card's mobile number. */
export function EditMobileDialog({ customer, onClose }: { customer: Customer; onClose: () => void }) {
  const { t } = useTranslation();
  const patchCustomer = usePatchCustomer();
  const [mobile, setMobile] = useState(customer.mobile || "");

  const handleConfirm = async () => {
    await patchCustomer(customer.srcNo, { mobile: mobile.trim() });
    onClose();
  };

  return (
    <CustomerDialog customer={customer} title={t("customers.editMobile")}
      fieldLabel={t("customers.mobile")} confirmLabel={t("common.save")} onConfirm={handleConfirm} onClose={onClose}>
      <input
        type="tel"
        value={mobile}
        onChange={(e) => setMobile(e.target.value)}
        placeholder={t("customers.mobilePlaceholder")}
        className="input-field w-full mb-4"
        autoFocus
      />
    </CustomerDialog>
  );
}
