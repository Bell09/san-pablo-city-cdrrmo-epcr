/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect } from "react";
import { Trash2, AlertTriangle } from "lucide-react";
import { useColors } from "./ThemeContext";
import { EpcrRecord } from "../types/epcr";

export function ConfirmDeleteDialog({
  record,
  busy,
  onConfirm,
  onCancel,
}: {
  record: EpcrRecord;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { C, isDark } = useColors();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onCancel]);

  const photoCount = record.photos.length;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 eq-display"
      style={{ background: "rgba(10,16,8,0.55)", backdropFilter: "blur(2px)" }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <div
        className="w-full max-w-[440px] rounded-2xl border p-6 shadow-2xl"
        style={{ background: isDark ? "#131a26" : "#ffffff", borderColor: C.line }}
      >
        <div className="flex items-start gap-3.5">
          <span
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
            style={{ background: "rgba(184,48,48,0.12)", color: C.critical }}
          >
            <AlertTriangle size={20} />
          </span>
          <div>
            <h2 id="delete-title" className="text-[17px] font-extrabold tracking-tight" style={{ color: C.text }}>
              Permanently delete {record.id}?
            </h2>
            <p className="mt-2 text-[13.5px] leading-relaxed" style={{ color: C.textSoft }}>
              This removes the record
              {photoCount > 0 ? ` and its ${photoCount} photo${photoCount === 1 ? "" : "s"}` : ""} from the registry. It{" "}
              <strong>cannot be undone</strong>. The deletion is written to the audit log.
            </p>
            {record.status !== "Archived" && (
              <p className="mt-2 text-[12.5px]" style={{ color: C.textFaint }}>
                Tip: archiving keeps the record read-only and restorable instead.
              </p>
            )}
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-2.5">
          <button
            type="button"
            autoFocus
            disabled={busy}
            onClick={onCancel}
            className="eq-display eq-focus rounded-xl border px-4 py-2.5 text-[13.5px] font-semibold cursor-pointer disabled:opacity-50"
            style={{ borderColor: C.line, color: C.text }}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="eq-display eq-focus inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-[13.5px] font-semibold text-white cursor-pointer disabled:opacity-60"
            style={{ background: C.critical }}
          >
            <Trash2 size={15} />
            {busy ? "Deleting…" : "Delete permanently"}
          </button>
        </div>
      </div>
    </div>
  );
}
