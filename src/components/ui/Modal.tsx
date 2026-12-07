"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef } from "react";

type ModalProps = {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  actionLabel?: string;
};

// Lembar bawah di HP, dialog tengah di desktop.
export default function Modal({ isOpen, onClose, title, children, actionLabel = "Selesai" }: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const titleId = useId();

  useEffect(() => {
    if (!isOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCloseRef.current();
    window.addEventListener("keydown", onKey);
    panelRef.current?.focus();
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <div className="animate-modal-backdrop fixed inset-0 bg-ink/50 backdrop-blur-[2px]" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="animate-modal-panel relative flex max-h-[92dvh] w-full flex-col rounded-t-2xl bg-paper shadow-pop outline-none sm:max-h-[85dvh] sm:max-w-xl sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-4 px-5 pb-3 pt-4 sm:px-6 sm:pt-5">
          <div className="min-w-0">
            <span aria-hidden="true" className="mx-auto mb-3 block h-1 w-9 rounded-full bg-line sm:hidden" />
            <h2 id={titleId} className="text-lg font-semibold tracking-[-0.02em] text-ink">
              {title}
            </h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Tutup"
            className="-mr-1 -mt-1 shrink-0 rounded-full p-2 text-muted transition-colors hover:bg-accent-soft hover:text-ink"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain px-5 pb-5 sm:px-6">{children}</div>
        <div className="border-t border-line bg-canvas/60 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 sm:px-6 sm:pb-4">
          <button
            onClick={onClose}
            className="min-h-12 w-full rounded-md bg-ink px-6 text-sm font-semibold text-white transition-colors hover:bg-accent"
          >
            {actionLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
