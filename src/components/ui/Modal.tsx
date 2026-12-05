"use client";

import { X } from "lucide-react";
import { useEffect, useRef } from "react";

type ModalProps = {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  actionLabel?: string;
};

// Bottom sheet di HP, modal tengah di desktop.
export default function Modal({ isOpen, onClose, title, children, actionLabel = "Selesai" }: ModalProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-ink/45" onClick={onClose} aria-hidden="true" />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative flex max-h-[92dvh] w-full flex-col rounded-t-xl bg-paper sm:max-w-lg sm:rounded-xl sm:max-h-[85vh]"
      >
        <div className="flex items-center justify-between gap-4 border-b border-line p-5">
          <h3 className="text-xl font-semibold tracking-[-0.02em]">{title}</h3>
          <button onClick={onClose} aria-label="Tutup" className="-m-2 rounded-full p-2 text-muted hover:bg-accent-soft hover:text-ink">
            <X size={20} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain p-5">{children}</div>
        <div className="border-t border-line p-4">
          <button
            onClick={onClose}
            className="min-h-12 w-full rounded-md bg-ink px-6 text-[15px] font-semibold text-white hover:bg-accent"
          >
            {actionLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
