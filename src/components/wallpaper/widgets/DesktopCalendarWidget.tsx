import React, { useMemo, useState } from "react";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Plus, Trash2 } from "lucide-react";
import { useTelemetryStore } from "../../../store/useTelemetryStore";
import type { DesktopCalendarStyle, DesktopWidgetConfig } from "../../../types/desktopWidgets";

interface DesktopCalendarWidgetProps {
  config: DesktopWidgetConfig;
}

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

function toDateKey(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export const DesktopCalendarWidget: React.FC<DesktopCalendarWidgetProps> = ({ config }) => {
  const calendar = useTelemetryStore((s) => s.calendar);
  const refreshCalendar = useTelemetryStore((s) => s.refreshCalendar);
  const createCalendarEvent = useTelemetryStore((s) => s.createCalendarEvent);
  const deleteCalendarEvent = useTelemetryStore((s) => s.deleteCalendarEvent);
  const events = calendar.events;

  const today = new Date();
  const todayKey = toDateKey(today.getFullYear(), today.getMonth() + 1, today.getDate());
  const [cursor, setCursor] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [newTitle, setNewTitle] = useState("");
  const [newTime, setNewTime] = useState("09:00");

  const style: DesktopCalendarStyle =
    config.sizeMode === "maximized"
      ? "full-planner"
      : ((config.style as DesktopCalendarStyle) || "monthly-grid");

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const monthLabel = cursor.toLocaleDateString(undefined, { month: "long", year: "numeric" });

  const days = useMemo(() => {
    const firstDay = new Date(year, month, 1).getDay();
    const totalDays = new Date(year, month + 1, 0).getDate();
    const cells: (number | null)[] = Array.from({ length: firstDay }, () => null);
    for (let d = 1; d <= totalDays; d++) cells.push(d);
    return cells;
  }, [year, month]);

  const upcomingEvents = useMemo(
    () =>
      [...events]
        .filter((e) => e.date >= todayKey)
        .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime)),
    [events, todayKey]
  );

  const selectedDayEvents = useMemo(
    () => events.filter((e) => e.date === selectedDate),
    [events, selectedDate]
  );

  const handleAddEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    await createCalendarEvent({
      title: newTitle.trim(),
      date: selectedDate,
      startTime: newTime,
      endTime: "23:59",
      category: "meeting",
    }).catch(() => {});
    setNewTitle("");
    await refreshCalendar();
  };

  const handleDeleteEvent = async (id: string) => {
    await deleteCalendarEvent(id).catch(() => {});
    await refreshCalendar();
  };

  if (style === "compact-agenda") {
    return (
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
          <CalendarIcon className="h-3.5 w-3.5 text-[var(--accent-active)]" />
          <span>Upcoming Agenda</span>
        </div>
        {upcomingEvents.length === 0 ? (
          <div className="text-[11px] text-white/55">No upcoming events scheduled.</div>
        ) : (
          <div className="space-y-1.5">
            {upcomingEvents.slice(0, 5).map((ev) => (
              <div
                key={ev.id}
                className="flex items-center justify-between rounded-lg bg-white/8 px-2.5 py-1.5 text-[11px]"
              >
                <span className="truncate font-medium text-white">{ev.title}</span>
                <span className="ml-2 shrink-0 text-[10px] text-white/60">
                  {ev.date.slice(5)} • {ev.startTime}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  const gridBlock = (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-white">{monthLabel}</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setCursor(new Date(year, month - 1, 1))}
            className="cursor-pointer rounded p-1 text-white/70 hover:bg-white/10"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setCursor(new Date(year, month + 1, 1))}
            className="cursor-pointer rounded p-1 text-white/70 hover:bg-white/10"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-[10px] text-white/50">
        {WEEKDAYS.map((d, i) => (
          <span key={i}>{d}</span>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-[11px]">
        {days.map((day, idx) => {
          if (!day) return <span key={idx} />;
          const key = toDateKey(year, month + 1, day);
          const isToday = key === todayKey;
          const isSel = key === selectedDate;
          const hasEvent = events.some((e) => e.date === key);
          return (
            <button
              key={key}
              type="button"
              onClick={() => setSelectedDate(key)}
              className={`relative flex h-7 cursor-pointer flex-col items-center justify-center rounded-lg transition-colors ${
                isSel
                  ? "bg-[var(--accent-active)] font-bold text-black"
                  : isToday
                    ? "bg-white/15 font-semibold text-white"
                    : "text-white/85 hover:bg-white/10"
              }`}
            >
              <span>{day}</span>
              {hasEvent && (
                <span
                  className={`h-1 w-1 rounded-full ${
                    isSel ? "bg-black" : "bg-[var(--accent-active)]"
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );

  if (style === "monthly-grid") {
    return (
      <div className="space-y-3">
        {gridBlock}
        <div className="border-t border-white/10 pt-2">
          <div className="mb-1 text-[10.5px] font-medium text-white/65">
            {selectedDate} ({selectedDayEvents.length})
          </div>
          <div className="space-y-1">
            {selectedDayEvents.slice(0, 3).map((ev) => (
              <div
                key={ev.id}
                className="flex items-center justify-between rounded-lg bg-white/8 px-2 py-1 text-[11px]"
              >
                <span className="truncate">{ev.title}</span>
                <span className="ml-2 text-[10px] text-white/60">{ev.startTime}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // full-planner
  return (
    <div className="grid h-full grid-cols-2 gap-4">
      <div>{gridBlock}</div>
      <div className="flex flex-col border-l border-white/10 pl-4">
        <div className="mb-2 text-xs font-semibold text-white">
          Events on {selectedDate}
        </div>
        <div className="flex-1 space-y-1.5 overflow-y-auto">
          {selectedDayEvents.length === 0 ? (
            <div className="text-[11px] text-white/55">No events on this day.</div>
          ) : (
            selectedDayEvents.map((ev) => (
              <div
                key={ev.id}
                className="flex items-center justify-between rounded-lg bg-white/8 px-2.5 py-1.5 text-[11px]"
              >
                <div>
                  <div className="font-medium text-white">{ev.title}</div>
                  <div className="text-[10px] text-white/55">{ev.startTime}</div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDeleteEvent(ev.id)}
                  className="cursor-pointer rounded p-1 text-white/50 hover:bg-red-500/20 hover:text-red-200"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
        <form onSubmit={(e) => void handleAddEvent(e)} className="mt-2 flex gap-1.5 pt-2">
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="New event..."
            className="flex-1 rounded-lg border border-white/15 bg-black/30 px-2 py-1 text-[11px] text-white placeholder:text-white/40 focus:border-[var(--accent-active)] focus:outline-none"
          />
          <input
            type="time"
            value={newTime}
            onChange={(e) => setNewTime(e.target.value)}
            className="rounded-lg border border-white/15 bg-black/30 px-1.5 py-1 text-[11px] text-white"
          />
          <button
            type="submit"
            className="flex cursor-pointer items-center justify-center rounded-lg bg-[var(--accent-active)] px-2.5 text-black hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>
    </div>
  );
};
