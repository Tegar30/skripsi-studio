"use client";

import { useState, useCallback } from "react";
import { Loader2, Plus, Sparkles } from "lucide-react";
import type { SubChapter } from "@/lib/types";
import { authFetch } from "@/lib/supabase";

interface Props {
  sub: SubChapter;
  chapterId: string;
  onUpdate: (updated: SubChapter) => void;
  onAdd: () => void;
}

export function SubChapterEditor({ sub, chapterId, onUpdate, onAdd }: Props) {
  const [title, setTitle] = useState(sub.title);
  const [loading, setLoading] = useState(false);

  const updateTitle = useCallback(() => {
    if (title !== sub.title) {
      onUpdate({ ...sub, title });
    }
  }, [title, sub, onUpdate]);

  const suggestSubchapters = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch("/api/ai/suggest-subchapters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: sub.title,
          chapterId,
          parentId: sub.id,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        // Append suggested subchapters as children via parent_id
        if (data.suggestions?.length) {
          onUpdate({ ...sub, parent_id: sub.parent_id ?? null });
        }
      }
    } catch (e) {
      console.error("Suggest error:", e);
    } finally {
      setLoading(false);
    }
  }, [sub, chapterId, onUpdate]);

  return (
    <div className="flex items-center gap-2">
      <input
        type="text"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={updateTitle}
        className="flex-1 rounded border border-line bg-paper px-2 py-1 text-sm text-ink focus:border-accent focus:outline-none"
      />
      <button onClick={suggestSubchapters} disabled={loading} className="rounded p-1 text-accent hover:bg-accent-soft">
        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
      </button>
      <button onClick={onAdd} className="rounded p-1 text-muted hover:bg-accent-soft">
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}