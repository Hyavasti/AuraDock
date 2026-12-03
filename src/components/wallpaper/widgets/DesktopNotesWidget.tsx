import React, { useState } from "react";
import { CheckSquare, Plus, Square, Trash2 } from "lucide-react";
import { useDesktopWidgetsStore } from "../../../store/useDesktopWidgetsStore";
import type { DesktopNotesStyle, DesktopWidgetConfig } from "../../../types/desktopWidgets";

interface DesktopNotesWidgetProps {
  config: DesktopWidgetConfig;
}

export const DesktopNotesWidget: React.FC<DesktopNotesWidgetProps> = ({ config }) => {
  const {
    notes,
    activeNoteId,
    setActiveNoteId,
    addNote,
    updateNote,
    deleteNote,
  } = useDesktopWidgetsStore();

  const [newTask, setNewTask] = useState("");
  const activeNote = notes.find((n) => n.id === activeNoteId) ?? notes[0];

  const style: DesktopNotesStyle =
    config.sizeMode === "maximized"
      ? "maximized-board"
      : ((config.style as DesktopNotesStyle) || "sticky-card");

  const addChecklist = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTask.trim() || !activeNote) return;
    void updateNote(activeNote.id, {
      checklist: [
        ...activeNote.checklist,
        { id: `chk-${Date.now()}`, text: newTask.trim(), done: false },
      ],
    });
    setNewTask("");
  };

  const toggleItem = (itemId: string) => {
    if (!activeNote) return;
    void updateNote(activeNote.id, {
      checklist: activeNote.checklist.map((c) =>
        c.id === itemId ? { ...c, done: !c.done } : c
      ),
    });
  };

  const editor = activeNote && (
    <div className="flex h-full flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <input
          type="text"
          value={activeNote.title}
          onChange={(e) => void updateNote(activeNote.id, { title: e.target.value })}
          className="w-full bg-transparent text-xs font-semibold text-white focus:outline-none"
          placeholder="Note title..."
        />
        <button
          type="button"
          onClick={() => void addNote()}
          title="New note"
          className="cursor-pointer rounded p-1 text-white/70 hover:bg-white/10 hover:text-white"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>

      {style !== "checklist-board" && (
        <textarea
          value={activeNote.content}
          onChange={(e) => void updateNote(activeNote.id, { content: e.target.value })}
          placeholder="Write a quick note..."
          rows={style === "maximized-board" ? 6 : 3}
          className="w-full resize-none rounded-xl border border-white/10 bg-black/20 p-2 text-[11.5px] text-white/90 placeholder:text-white/40 focus:border-[var(--accent-active)] focus:outline-none"
        />
      )}

      {(style === "checklist-board" || style === "maximized-board") && (
        <div className="flex flex-1 flex-col gap-1.5 overflow-y-auto">
          {activeNote.checklist.map((item) => (
            <div
              key={item.id}
              className="flex items-center gap-2 rounded-lg bg-white/6 px-2 py-1 text-[11px]"
            >
              <button
                type="button"
                onClick={() => toggleItem(item.id)}
                className="cursor-pointer text-[var(--accent-active)]"
              >
                {item.done ? (
                  <CheckSquare className="h-3.5 w-3.5" />
                ) : (
                  <Square className="h-3.5 w-3.5 text-white/55" />
                )}
              </button>
              <span className={item.done ? "line-through text-white/45" : "text-white/90"}>
                {item.text}
              </span>
            </div>
          ))}
          <form onSubmit={addChecklist} className="mt-auto flex gap-1.5 pt-1">
            <input
              type="text"
              value={newTask}
              onChange={(e) => setNewTask(e.target.value)}
              placeholder="Add checklist item..."
              className="flex-1 rounded-lg border border-white/10 bg-black/25 px-2 py-1 text-[11px] text-white placeholder:text-white/40 focus:border-[var(--accent-active)] focus:outline-none"
            />
            <button
              type="submit"
              className="cursor-pointer rounded-lg bg-[var(--accent-active)] px-2 text-[11px] font-semibold text-black"
            >
              Add
            </button>
          </form>
        </div>
      )}
    </div>
  );

  if (style === "maximized-board") {
    return (
      <div className="grid h-full grid-cols-[170px_1fr] gap-3">
        <div className="flex flex-col gap-1 border-r border-white/10 pr-2.5">
          <div className="mb-1 flex items-center justify-between text-[10.5px] font-semibold text-white/65">
            <span>Notes ({notes.length})</span>
            <button
              type="button"
              onClick={() => void addNote()}
              className="cursor-pointer rounded p-1 hover:bg-white/10"
            >
              <Plus className="h-3 w-3" />
            </button>
          </div>
          <div className="flex-1 space-y-1 overflow-y-auto">
            {notes.map((n) => (
              <div
                key={n.id}
                onClick={() => setActiveNoteId(n.id)}
                className={`flex cursor-pointer items-center justify-between rounded-lg px-2 py-1.5 text-[11px] ${
                  n.id === activeNote?.id
                    ? "bg-white/15 font-medium text-white"
                    : "text-white/70 hover:bg-white/8"
                }`}
              >
                <span className="truncate">{n.title || "Untitled"}</span>
                {notes.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void deleteNote(n.id);
                    }}
                    className="cursor-pointer p-0.5 text-white/40 hover:text-red-300"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
        <div>{editor}</div>
      </div>
    );
  }

  return editor;
};
