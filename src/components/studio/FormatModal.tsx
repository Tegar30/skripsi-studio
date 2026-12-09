"use client";

import { Save } from "lucide-react";
import Modal from "@/components/ui/Modal";
import { TypographySection } from "@/components/settings/TypographySection";
import { NumberingSection } from "@/components/settings/NumberingSection";
import { PaperMarginSection } from "@/components/settings/PaperMarginSection";
import { PageNumberSection } from "@/components/settings/PageNumberSection";
import { SpacingSection } from "@/components/settings/SpacingSection";
import { HierarchyCitationSection } from "@/components/settings/HierarchyCitationSection";
import { generateFrontMatter } from "../../lib/academic/front-matter-generator";
import type { LayoutPreferences } from "../../lib/preferences";
import type { Chapter } from "../../lib/types";
import { useMemo } from "react";

interface FormatModalProps {
  isOpen: boolean;
  onClose: () => void;
  layout: LayoutPreferences;
  onLayoutChange: (patch: Partial<LayoutPreferences>) => void;
  chapters: Chapter[];
  activeChapterId: string | undefined;
  content: string;
  onSave: () => void;
}

export function FormatModal({
  isOpen,
  onClose,
  layout,
  onLayoutChange,
  chapters,
  activeChapterId,
  content,
  onSave,
}: FormatModalProps) {
  const frontMatter = useMemo(() => {
    if (!isOpen) return { toc: [], lot: [], lof: [] };
    const manuscriptText = [
      ...chapters
        .filter((ch) => ch.id !== activeChapterId)
        .map((ch) => ch.content),
      content,
    ].join("\n\n");
    return generateFrontMatter(
      chapters,
      manuscriptText,
      layout.numbering_style
    );
  }, [isOpen, chapters, activeChapterId, content, layout.numbering_style]);

  const handleSaveAndClose = () => {
    onSave();
    onClose();
  };

  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleSaveAndClose}
      title="Pengaturan Format Proyek"
      actionLabel="Simpan & Tutup"
    >
      <div className="space-y-5">
        <TypographySection layout={layout} update={onLayoutChange} />
        <NumberingSection layout={layout} update={onLayoutChange} />
        <PaperMarginSection layout={layout} update={onLayoutChange} />
        <PageNumberSection layout={layout} update={onLayoutChange} />
        <SpacingSection layout={layout} update={onLayoutChange} />
        <HierarchyCitationSection layout={layout} update={onLayoutChange} />

        <div className="rounded-lg border border-line bg-canvas p-4">
          <h4 className="mb-3 text-sm font-semibold text-ink">
            Pratinjau Daftar Isi, Tabel, Gambar
          </h4>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">
                Daftar Isi
              </p>
              <ul className="space-y-0.5 text-xs leading-5 text-ink">
                {frontMatter.toc.slice(0, 10).map((entry) => (
                  <li
                    key={entry.id}
                    style={{ paddingLeft: `${(entry.level - 1) * 8}px` }}
                  >
                    {entry.label}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">
                Daftar Tabel
              </p>
              <ul className="space-y-0.5 text-xs leading-5 text-ink">
                {frontMatter.lot.length ? (
                  frontMatter.lot.map((entry) => (
                    <li key={entry.id}>{entry.label}</li>
                  ))
                ) : (
                  <li className="text-muted">Belum ada</li>
                )}
              </ul>
            </div>
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">
                Daftar Gambar
              </p>
              <ul className="space-y-0.5 text-xs leading-5 text-ink">
                {frontMatter.lof.length ? (
                  frontMatter.lof.map((entry) => (
                    <li key={entry.id}>{entry.label}</li>
                  ))
                ) : (
                  <li className="text-muted">Belum ada</li>
                )}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
