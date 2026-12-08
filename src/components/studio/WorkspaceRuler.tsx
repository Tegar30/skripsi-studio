"use client";

import { useEffect, useRef } from "react";

interface WorkspaceRulerProps {
  paperWidthPx: number;
  paperWidthCm?: number;
  marginLeftCm: number;
  marginRightCm: number;
  indentLeftCm?: number;
  indentRightCm?: number;
  onChangeMargin?: (side: "left" | "right", cm: number) => void;
}

export function WorkspaceRuler({
  paperWidthPx,
  paperWidthCm = 21,
  marginLeftCm,
  marginRightCm,
  indentLeftCm = 0,
  indentRightCm = 0,
  onChangeMargin,
}: WorkspaceRulerProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
    };
  }, []);
  const pxPerCm = paperWidthPx / paperWidthCm;
  const leftPx = Math.max(
    0,
    Math.min(paperWidthPx * 0.4, marginLeftCm * pxPerCm)
  );
  const rightPx = Math.max(
    0,
    Math.min(paperWidthPx * 0.4, marginRightCm * pxPerCm)
  );
  const indentLeftPx = leftPx + Math.max(0, indentLeftCm * pxPerCm);
  const indentRightPx =
    paperWidthPx - rightPx - Math.max(0, indentRightCm * pxPerCm);

  const startDrag = (side: "left" | "right", e: React.PointerEvent) => {
    if (!onChangeMargin || !trackRef.current) return;
    e.preventDefault();
    const rect = trackRef.current.getBoundingClientRect();

    const onMove = (ev: PointerEvent) => {
      const relX = ev.clientX - rect.left;
      const rawCm =
        side === "left" ? relX / pxPerCm : (rect.width - relX) / pxPerCm;
      const clamped = Math.max(1, Math.min(6, Math.round(rawCm * 2) / 2));
      onChangeMargin(side, clamped);
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    dragCleanupRef.current = onUp;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const totalCm = Math.floor(paperWidthCm);
  const ticks: number[] = [];
  for (let cm = 0; cm <= totalCm; cm += 1) {
    ticks.push(cm);
  }

  return (
    <div
      className="hidden h-6 shrink-0 select-none overflow-hidden border-b border-line bg-canvas sm:block"
      aria-label="Penggaris margin dan indentasi"
    >
      <div
        ref={trackRef}
        className="relative mx-auto h-full bg-paper"
        style={{ width: `${paperWidthPx}px` }}
      >
        {/* Area margin kiri & kanan */}
        <div
          className="pointer-events-none absolute inset-y-0 left-0 bg-line/60"
          style={{ width: `${leftPx}px` }}
        />
        <div
          className="pointer-events-none absolute inset-y-0 right-0 bg-line/60"
          style={{ width: `${rightPx}px` }}
        />

        {/* Skala cm & 0.5 cm */}
        {ticks.map((cm) => {
          const x = cm * pxPerCm;
          const halfX = (cm + 0.5) * pxPerCm;
          return (
            <div key={cm}>
              {cm > 0 && cm < totalCm ? (
                <div
                  className="pointer-events-none absolute top-0 flex -translate-x-1/2 flex-col items-center"
                  style={{ left: `${x}px` }}
                >
                  <span className="text-[9px] font-medium leading-[14px] tabular-nums text-muted">
                    {cm}
                  </span>
                  <span className="h-2 w-px bg-muted/50" />
                </div>
              ) : null}
              {cm < totalCm ? (
                <span
                  className="pointer-events-none absolute bottom-0 h-1.5 w-px bg-muted/35"
                  style={{ left: `${halfX}px` }}
                />
              ) : null}
            </div>
          );
        })}

        {/* Indikator indentasi paragraf aktif */}
        {indentLeftCm > 0 ? (
          <div
            className="pointer-events-none absolute bottom-0 h-2 w-2 -translate-x-1/2 bg-accent"
            style={{
              left: `${Math.min(paperWidthPx - rightPx, indentLeftPx)}px`,
              clipPath: "polygon(50% 0%, 0% 100%, 100% 100%)",
            }}
            title={`Indentasi kiri: ${indentLeftCm} cm`}
          />
        ) : null}
        {indentRightCm > 0 ? (
          <div
            className="pointer-events-none absolute bottom-0 h-2 w-2 -translate-x-1/2 bg-accent"
            style={{
              left: `${Math.max(leftPx, indentRightPx)}px`,
              clipPath: "polygon(50% 0%, 0% 100%, 100% 100%)",
            }}
            title={`Indentasi kanan: ${indentRightCm} cm`}
          />
        ) : null}

        {/* Handle margin kiri */}
        {onChangeMargin ? (
          <button
            type="button"
            onPointerDown={(e) => startDrag("left", e)}
            className="absolute inset-y-0 z-10 w-2 -translate-x-1/2 cursor-ew-resize bg-transparent hover:bg-accent/30 focus-visible:bg-accent/40"
            style={{ left: `${leftPx}px` }}
            title={`Margin Kiri: ${marginLeftCm} cm (geser untuk mengubah)`}
            aria-label={`Atur margin kiri, saat ini ${marginLeftCm} cm`}
          >
            <span className="mx-auto block h-full w-0.5 bg-accent" />
          </button>
        ) : null}

        {/* Handle margin kanan */}
        {onChangeMargin ? (
          <button
            type="button"
            onPointerDown={(e) => startDrag("right", e)}
            className="absolute inset-y-0 z-10 w-2 translate-x-1/2 cursor-ew-resize bg-transparent hover:bg-accent/30 focus-visible:bg-accent/40"
            style={{ right: `${rightPx}px` }}
            title={`Margin Kanan: ${marginRightCm} cm (geser untuk mengubah)`}
            aria-label={`Atur margin kanan, saat ini ${marginRightCm} cm`}
          >
            <span className="mx-auto block h-full w-0.5 bg-accent" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
