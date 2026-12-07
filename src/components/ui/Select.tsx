"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

export type SelectOption = { value: string; label: string; hint?: string };

type Props = {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  /** Dipakai sebagai label aksesibel dan judul daftar. */
  label?: string;
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  /** Lebar pemicu. Daftar pilihan selalu minimal selebar pemicu. */
  className?: string;
  /** Varian rapat untuk bilah alat editor. */
  compact?: boolean;
};

const MENU_MAX = 288;
const ITEM_H = 38;

// Daftar pilihan dirender sendiri, bukan <select> bawaan OS: dropdown native
// selalu gelap mengikuti tema sistem dan tidak bisa ditata dari CSS.
export default function Select({ value, onChange, options, label, placeholder, disabled, id, className, compact }: Props) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [style, setStyle] = useState<React.CSSProperties>({});
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const selectedIndex = options.findIndex((o) => o.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  const place = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const width = Math.max(rect.width, 176);
    const height = Math.min(options.length * ITEM_H + 12, MENU_MAX);
    const left = Math.min(Math.max(8, rect.left), window.innerWidth - width - 8);
    const below = rect.bottom + 6;
    const flipUp = below + height > window.innerHeight - 8 && rect.top > height + 12;

    setStyle(
      flipUp
        ? { left, minWidth: width, width: "max-content", maxWidth: "calc(100vw - 16px)", bottom: window.innerHeight - rect.top + 6, maxHeight: height }
        : { left, minWidth: width, width: "max-content", maxWidth: "calc(100vw - 16px)", top: below, maxHeight: height }
    );
  }, [options.length]);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;

    const onPointer = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onScroll = (e: Event) => {
      if (menuRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    const onResize = () => setOpen(false);

    document.addEventListener("mousedown", onPointer);
    document.addEventListener("touchstart", onPointer, { passive: true });
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("touchstart", onPointer);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const el = menuRef.current;
    const node = el?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    node?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const commit = (index: number) => {
    const option = options[index];
    if (option) onChange(option.value);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const openMenu = () => {
    if (disabled) return;
    setActive(selectedIndex >= 0 ? selectedIndex : 0);
    setOpen(true);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openMenu();
      }
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      return;
    }
    if (e.key === "Tab") {
      setOpen(false);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(options.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Home") {
      e.preventDefault();
      setActive(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setActive(options.length - 1);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      commit(active);
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={label}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={onKeyDown}
        className={`flex w-full items-center justify-between gap-2 rounded-md border bg-paper text-left text-ink transition-colors hover:border-muted/50 disabled:bg-canvas disabled:text-muted disabled:hover:border-line ${compact ? "h-7 px-2 text-xs" : "min-h-11 px-3 py-2 text-sm"} ${open ? "border-accent ring-2 ring-accent/10" : "border-line"} ${className ?? ""}`}
      >
        <span className={`min-w-0 flex-1 ${compact ? "truncate" : "whitespace-normal leading-snug"} ${selected ? "" : "text-muted"}`}>
          {selected?.label ?? placeholder ?? "Pilih"}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`h-4 w-4 shrink-0 text-muted transition-transform duration-150 ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open
        ? createPortal(
            <div
              ref={menuRef}
              id={listId}
              role="listbox"
              aria-label={label}
              tabIndex={-1}
              onKeyDown={onKeyDown}
              style={style}
              className="animate-pop-in fixed z-[70] overflow-y-auto overscroll-contain rounded-lg border border-line bg-paper p-1.5 shadow-pop"
            >
              {options.length === 0 ? (
                <p className="px-3 py-4 text-center text-sm text-muted">Tidak ada pilihan</p>
              ) : (
                options.map((option, index) => {
                  const isSelected = option.value === value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="option"
                      data-index={index}
                      aria-selected={isSelected}
                      onMouseEnter={() => setActive(index)}
                      onClick={() => commit(index)}
                      className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm transition-colors ${
                        index === active ? "bg-accent-soft text-ink" : "text-ink hover:bg-accent-soft/60"
                      }`}
                    >
                      <span className="min-w-0 flex-1">
                        <span className={`block whitespace-normal leading-snug ${isSelected ? "font-semibold" : ""}`}>{option.label}</span>
                        {option.hint ? <span className="block whitespace-normal text-xs text-muted">{option.hint}</span> : null}
                      </span>
                      {isSelected ? <Check aria-hidden="true" className="h-4 w-4 shrink-0 text-accent" /> : null}
                    </button>
                  );
                })
              )}
            </div>,
            document.body
          )
        : null}
    </>
  );
}
