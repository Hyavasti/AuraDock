import React, { useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Link2,
  Pin,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { useTelemetryStore } from '../../store/useTelemetryStore';
import { useDesktopWidgetsStore } from '../../store/useDesktopWidgetsStore';
import type { CalendarEventCategory, CalendarEventItem } from '../../types/telemetry';
import { WidgetPopoverShell } from './WidgetPopoverShell';

interface CalendarWidgetProps {
  isVertical?: boolean;
}

const CATEGORY_OPTIONS: {
  value: CalendarEventCategory;
  label: string;
  color: string;
  bg: string;
}[] = [
  {
    value: 'meeting',
    label: 'Meeting',
    color: 'oklch(0.78 0.14 230)',
    bg: 'oklch(0.78 0.14 230 / 0.22)',
  },
  {
    value: 'payment',
    label: 'Payment',
    color: 'oklch(0.76 0.16 310)',
    bg: 'oklch(0.76 0.16 310 / 0.22)',
  },
  {
    value: 'payout',
    label: 'Payout',
    color: 'oklch(0.78 0.15 155)',
    bg: 'oklch(0.78 0.15 155 / 0.22)',
  },
  {
    value: 'renewal',
    label: 'Renewal',
    color: 'oklch(0.80 0.15 75)',
    bg: 'oklch(0.80 0.15 75 / 0.22)',
  },
  {
    value: 'deadline',
    label: 'Deadline',
    color: 'oklch(0.72 0.18 22)',
    bg: 'oklch(0.72 0.18 22 / 0.22)',
  },
];

const CATEGORY_COLORS: Record<string, string> = Object.fromEntries(
  CATEGORY_OPTIONS.map((c) => [c.value, c.color])
);

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatDateKey(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function formatEventDateShort(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  const parsed = new Date(y, m - 1, d);
  return parsed.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export const CalendarWidget: React.FC<CalendarWidgetProps> = ({ isVertical = false }) => {
  const {
    calendar,
    activePopover,
    setActivePopover,
    refreshCalendar,
    createCalendarEvent,
    updateCalendarEvent,
    deleteCalendarEvent,
    setCalendarIcsUrl,
    importCalendarIcs,
  } = useTelemetryStore();
  const pinWidgetToDesktop = useDesktopWidgetsStore((s) => s.pinWidgetToDesktop);

  const isOpen = activePopover === 'calendar';
  const now = new Date();
  const todayKey = formatDateKey(now.getFullYear(), now.getMonth() + 1, now.getDate());

  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [showCreator, setShowCreator] = useState(false);
  const [showIcsInput, setShowIcsInput] = useState(false);

  const [title, setTitle] = useState('');
  const [startTime, setStartTime] = useState('00:00');
  const [endTime, setEndTime] = useState('23:59');
  const [category, setCategory] = useState<CalendarEventCategory>('meeting');
  const [joinUrl, setJoinUrl] = useState('');
  const [icsDraft, setIcsDraft] = useState('');
  const [icsStatus, setIcsStatus] = useState<string | null>(null);
  const [icsBusy, setIcsBusy] = useState(false);
  const [movingEventId, setMovingEventId] = useState<string | null>(null);
  const [moveDateDraft, setMoveDateDraft] = useState('');
  const [isPillHovered, setIsPillHovered] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { activeTodayEvents, activeUpcomingEvents, hoverSections } = useMemo(() => {
    const todayAll = calendar.events.filter((ev) => ev.date === todayKey);
    const upcomingAll = calendar.events.filter((ev) => ev.date > todayKey);
    const activeToday = todayAll.filter((ev) => ev.status !== 'done');
    const activeUpcoming = upcomingAll.filter((ev) => ev.status !== 'done');

    const sections: { label: string; items: CalendarEventItem[] }[] = [];
    if (todayAll.length > 0) {
      sections.push({
        label: `Today • ${formatEventDateShort(todayKey)}`,
        items: todayAll,
      });
    }
    if (upcomingAll.length > 0) {
      sections.push({
        label: 'Upcoming',
        items: upcomingAll.slice(0, 6),
      });
    }

    return {
      activeTodayEvents: activeToday,
      activeUpcomingEvents: activeUpcoming,
      hoverSections: sections,
    };
  }, [calendar.events, todayKey]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEventItem[]>();
    for (const ev of calendar.events) {
      const list = map.get(ev.date) ?? [];
      list.push(ev);
      map.set(ev.date, list);
    }
    return map;
  }, [calendar.events]);

  const selectedDayEvents = eventsByDate.get(selectedDate) ?? [];

  const monthLabel = useMemo(() => {
    const d = new Date(calendar.year, calendar.month - 1, 1);
    return d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  }, [calendar.year, calendar.month]);

  const daysGrid = useMemo(() => {
    const firstDayOfWeek = new Date(calendar.year, calendar.month - 1, 1).getDay();
    const totalDays = new Date(calendar.year, calendar.month, 0).getDate();
    const cells: (number | null)[] = [];
    for (let i = 0; i < firstDayOfWeek; i++) cells.push(null);
    for (let d = 1; d <= totalDays; d++) cells.push(d);
    return cells;
  }, [calendar.year, calendar.month]);

  const shiftMonth = (delta: number) => {
    let nextM = calendar.month + delta;
    let nextY = calendar.year;
    if (nextM < 1) {
      nextM = 12;
      nextY -= 1;
    } else if (nextM > 12) {
      nextM = 1;
      nextY += 1;
    }
    void refreshCalendar(nextY, nextM);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setErrorMsg(null);
    try {
      await createCalendarEvent({
        title: title.trim(),
        date: selectedDate,
        startTime,
        endTime,
        category,
        joinUrl: joinUrl.trim() || undefined,
      });
      setTitle('');
      setJoinUrl('');
      setShowCreator(false);
    } catch (err) {
      setErrorMsg(String(err).replace(/^Error:\s*/i, ''));
    }
  };

  const handleIcsSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIcsStatus(null);
    setIcsBusy(true);
    try {
      await setCalendarIcsUrl(icsDraft);
      setIcsStatus(icsDraft.trim() ? 'ICS feed synced.' : 'ICS feed cleared.');
    } catch (err) {
      setIcsStatus(String(err).replace(/^Error:\s*/i, ''));
    } finally {
      setIcsBusy(false);
    }
  };

  const handleIcsFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIcsStatus(null);
    setIcsBusy(true);
    try {
      const text = await file.text();
      await importCalendarIcs(text);
      setIcsStatus(`Imported "${file.name}".`);
    } catch (err) {
      setIcsStatus(String(err).replace(/^Error:\s*/i, ''));
    } finally {
      setIcsBusy(false);
    }
  };

  const shortDateBadge = now.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });

  const activeCatMeta =
    CATEGORY_OPTIONS.find((c) => c.value === category) ?? CATEGORY_OPTIONS[0];

  return (
    <div
      className="relative flex items-center"
      onMouseEnter={() => setIsPillHovered(true)}
      onMouseLeave={() => setIsPillHovered(false)}
    >
      <button
        type="button"
        onClick={() => {
          setIsPillHovered(false);
          void setActivePopover('calendar');
        }}
        className={`flex cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-white/10 ${
          isVertical ? 'h-11 w-11 flex-col gap-0.5' : 'h-7 gap-1.5 px-2'
        }`}
      >
        <CalendarIcon className="h-3.5 w-3.5 shrink-0 text-amber-300" />
        <span className="font-mono text-[10.5px] font-medium tabular-nums text-[var(--text-primary)]">
          {shortDateBadge}
        </span>
        {!isVertical && (activeTodayEvents.length > 0 || activeUpcomingEvents.length > 0) && (
          <span className="flex items-center gap-1 rounded-full bg-white/10 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold tabular-nums text-white/90">
            <span className="flex items-center gap-0.5">
              {(activeTodayEvents.length > 0 ? activeTodayEvents : activeUpcomingEvents)
                .slice(0, 3)
                .map((ev) => (
                  <span
                    key={ev.id}
                    style={{
                      background: CATEGORY_COLORS[ev.category] ?? CATEGORY_COLORS.meeting,
                    }}
                    className="h-1.5 w-1.5 rounded-full"
                  />
                ))}
            </span>
            <span>
              {activeTodayEvents.length > 0
                ? `${activeTodayEvents.length} today`
                : `${activeUpcomingEvents.length} soon`}
            </span>
          </span>
        )}
      </button>

      {isPillHovered && activePopover === null && !isVertical && hoverSections.length > 0 && (
        <div
          style={{
            background: 'oklch(0.16 0.015 250 / 0.72)',
            borderColor: 'oklch(1 0 0 / 0.18)',
          }}
          className="pointer-events-none absolute left-0 top-full z-50 mt-2 w-72 rounded-2xl border p-2.5 shadow-2xl backdrop-blur-2xl [text-shadow:0_1px_2px_oklch(0.05_0.01_250_/_0.85)]"
        >
          <div className="space-y-2.5">
            {hoverSections.map((sec) => (
              <div key={sec.label} className="space-y-1">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-white/60">
                  {sec.label}
                </div>
                <div className="divide-y divide-white/10">
                  {sec.items.map((ev) => {
                    const color = CATEGORY_COLORS[ev.category] ?? CATEGORY_COLORS.meeting;
                    const catLabel =
                      ev.category.charAt(0).toUpperCase() + ev.category.slice(1).toLowerCase();
                    const isDone = ev.status === 'done';
                    const isInProgress = ev.status === 'in_progress';
                    return (
                      <div key={ev.id} className="flex items-center justify-between gap-2 py-1">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span
                            style={{
                              background: `${color}28`,
                              color,
                              border: `1px solid ${color}55`,
                            }}
                            className="shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold tracking-wide"
                          >
                            {catLabel}
                          </span>
                          <span
                            className={`truncate text-[11px] font-medium ${
                              isDone ? 'line-through text-white/50' : 'text-white'
                            }`}
                          >
                            {ev.title}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          {isInProgress && (
                            <span className="rounded bg-amber-400/20 px-1 py-0.5 text-[8.5px] font-semibold text-amber-200">
                              Active
                            </span>
                          )}
                          <span className="font-mono text-[9.5px] tabular-nums text-white/70">
                            {ev.date === todayKey ? ev.startTime : formatEventDateShort(ev.date)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <WidgetPopoverShell
        open={isOpen}
        title="Calendar & Agenda"
        subtitle={`${calendar.events.length} EVENTS`}
        widthClass="w-[540px]"
      >
        <div
          style={{
            background: 'oklch(0.18 0.015 250 / 0.22)',
            border: '1px solid oklch(1 0 0 / 0.14)',
          }}
          className="flex gap-3.5 rounded-xl p-3"
        >
          {/* Left Pane: High-contrast Monthly Grid */}
          <div className="w-[238px] shrink-0 border-r border-white/12 pr-3.5">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="text-[12.5px] font-semibold text-white">
                {monthLabel}
              </span>
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  className="cursor-pointer rounded-lg p-1 text-white/80 hover:bg-white/15 hover:text-white"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  className="cursor-pointer rounded-lg p-1 text-white/80 hover:bg-white/15 hover:text-white"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void pinWidgetToDesktop('calendar', 'expanded')}
                  title="Pin Calendar to Desktop Wallpaper"
                  className="cursor-pointer rounded-lg p-1 text-white/65 hover:bg-white/15 hover:text-[var(--accent-active)]"
                >
                  <Pin className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="mb-1.5 grid grid-cols-7 text-center text-[10px] font-semibold text-white/65">
              {WEEKDAYS.map((d) => (
                <span key={d}>{d}</span>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1 text-center">
              {daysGrid.map((day, idx) => {
                if (day === null) return <div key={`empty-${idx}`} className="h-7" />;
                const key = formatDateKey(calendar.year, calendar.month, day);
                const dayEvents = eventsByDate.get(key) ?? [];
                const isToday = key === todayKey;
                const isSelected = key === selectedDate;

                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSelectedDate(key)}
                    style={
                      isSelected
                        ? {
                            background: 'var(--accent-active)',
                            color: 'oklch(0.14 0.02 250)',
                          }
                        : isToday
                          ? {
                              background: 'oklch(0.32 0.025 250)',
                              border: '1px solid oklch(1 0 0 / 0.25)',
                            }
                          : {
                              background: 'oklch(0.25 0.015 250 / 0.55)',
                            }
                    }
                    className={`relative flex h-7 cursor-pointer flex-col items-center justify-center rounded-lg text-[11px] font-medium tabular-nums transition-colors ${
                      isSelected ? 'font-bold' : 'text-white/95 hover:bg-white/20'
                    }`}
                  >
                    <span>{day}</span>
                    {dayEvents.length > 0 && (
                      <div className="absolute bottom-0.5 flex items-center gap-0.5">
                        {dayEvents.slice(0, 3).map((ev) => (
                          <span
                            key={ev.id}
                            style={{
                              background: isSelected
                                ? 'oklch(0.16 0.02 250)'
                                : CATEGORY_COLORS[ev.category] ?? CATEGORY_COLORS.meeting,
                            }}
                            className="h-1 w-1 rounded-full"
                          />
                        ))}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Pane: Selected Day Agenda & Inline Creator */}
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <span className="font-mono text-[11.5px] font-semibold tabular-nums text-white">
                {selectedDate}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setIcsDraft(calendar.icsUrl || '');
                    setIcsStatus(null);
                    setShowIcsInput((v) => !v);
                    setShowCreator(false);
                  }}
                  title="Sync ICS Feed or Import .ics File"
                  className={`flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-medium transition-colors ${
                    showIcsInput
                      ? 'bg-sky-500/30 text-sky-100'
                      : 'bg-white/10 text-white/85 hover:bg-white/20 hover:text-white'
                  }`}
                >
                  <Link2 className="h-3 w-3" />
                  <span>ICS</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowCreator((v) => !v);
                    setShowIcsInput(false);
                  }}
                  className="flex cursor-pointer items-center gap-1 rounded-lg bg-sky-500/25 px-2.5 py-1 text-[10.5px] font-semibold text-sky-100 hover:bg-sky-500/35"
                >
                  {showCreator ? <X className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                  <span>{showCreator ? 'Cancel' : 'New Event'}</span>
                </button>
              </div>
            </div>

            {showIcsInput && (
              <div className="mb-2.5 space-y-2 border-b border-white/12 pb-2.5">
                <form
                  onSubmit={(e) => void handleIcsSave(e)}
                  className="flex items-center gap-1.5"
                >
                  <input
                    type="url"
                    value={icsDraft}
                    onChange={(e) => setIcsDraft(e.target.value)}
                    placeholder="https://calendar.google.com/.../basic.ics"
                    style={{
                      background: 'oklch(0.26 0.016 250)',
                      border: '1px solid oklch(1 0 0 / 0.16)',
                    }}
                    className="min-w-0 flex-1 rounded-lg px-2.5 py-1.5 text-[11px] text-white placeholder:text-white/45 focus:border-[var(--accent-active)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={icsBusy}
                    className="cursor-pointer rounded-lg bg-[var(--accent-active)] px-2.5 py-1.5 text-[10.5px] font-semibold text-[oklch(0.14_0.02_250)] disabled:opacity-50"
                  >
                    {icsBusy ? '...' : 'Sync'}
                  </button>
                </form>

                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <label className="cursor-pointer rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 font-medium text-white/90 hover:bg-white/20">
                    <span>Import .ics File</span>
                    <input
                      type="file"
                      accept=".ics,text/calendar"
                      onChange={(e) => void handleIcsFileImport(e)}
                      className="hidden"
                    />
                  </label>
                  {icsStatus && (
                    <span className="truncate text-sky-200">{icsStatus}</span>
                  )}
                </div>
              </div>
            )}

            {showCreator && (
              <form
                onSubmit={(e) => void handleCreateSubmit(e)}
                className="mb-2.5 space-y-2 border-b border-white/12 pb-2.5 text-[11px]"
              >
                {errorMsg && (
                  <div className="text-[10.5px] text-red-300">{errorMsg}</div>
                )}
                <input
                  type="text"
                  placeholder="Event title..."
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  style={{
                    background: 'oklch(0.26 0.016 250)',
                    border: '1px solid oklch(1 0 0 / 0.16)',
                  }}
                  className="w-full rounded-lg px-2.5 py-1.5 text-[11.5px] text-white placeholder:text-white/45 focus:border-[var(--accent-active)] focus:outline-none"
                />

                <div className="flex items-center gap-1.5">
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    style={{
                      background: 'oklch(0.26 0.016 250)',
                      border: '1px solid oklch(1 0 0 / 0.16)',
                    }}
                    className="rounded-lg px-2 py-1 font-mono text-[10.5px] tabular-nums text-white"
                  />
                  <span className="text-white/60">to</span>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    style={{
                      background: 'oklch(0.26 0.016 250)',
                      border: '1px solid oklch(1 0 0 / 0.16)',
                    }}
                    className="rounded-lg px-2 py-1 font-mono text-[10.5px] tabular-nums text-white"
                  />
                </div>

                {/* Visible Category Selector Pills */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-white/70">Category</span>
                    <span
                      style={{ color: activeCatMeta.color }}
                      className="font-semibold"
                    >
                      Selected: {activeCatMeta.label}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {CATEGORY_OPTIONS.map((opt) => {
                      const active = category === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setCategory(opt.value)}
                          style={{
                            background: active ? opt.bg : 'oklch(0.26 0.016 250)',
                            borderColor: active ? opt.color : 'oklch(1 0 0 / 0.12)',
                            color: active ? 'oklch(0.98 0.005 250)' : 'oklch(0.80 0.01 250)',
                          }}
                          className="flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1 text-[10.5px] font-medium transition-colors"
                        >
                          <span
                            style={{ background: opt.color }}
                            className="h-1.5 w-1.5 rounded-full"
                          />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    type="url"
                    placeholder="Meeting link (optional)"
                    value={joinUrl}
                    onChange={(e) => setJoinUrl(e.target.value)}
                    style={{
                      background: 'oklch(0.26 0.016 250)',
                      border: '1px solid oklch(1 0 0 / 0.16)',
                    }}
                    className="min-w-0 flex-1 rounded-lg px-2.5 py-1 text-[10.5px] text-white placeholder:text-white/45 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!title.trim()}
                    className="cursor-pointer rounded-lg bg-[var(--accent-active)] px-3 py-1 text-[10.5px] font-semibold text-[oklch(0.14_0.02_250)] disabled:opacity-40"
                  >
                    Add
                  </button>
                </div>
              </form>
            )}

            <div className="max-h-52 flex-1 divide-y divide-white/10 overflow-y-auto pr-0.5">
              {selectedDayEvents.length === 0 ? (
                <div className="py-6 text-center text-[11px] text-white/65">
                  No events scheduled for this day.
                </div>
              ) : (
                selectedDayEvents.map((ev) => {
                  const status = ev.status ?? 'pending';
                  const isDone = status === 'done';
                  const isInProgress = status === 'in_progress';
                  const isMoving = movingEventId === ev.id;

                  return (
                    <div key={ev.id} className="group py-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-start gap-2">
                          <span
                            style={{
                              background: CATEGORY_COLORS[ev.category] ?? CATEGORY_COLORS.meeting,
                            }}
                            className={`mt-1 h-2 w-2 shrink-0 rounded-full ${isDone ? 'opacity-45' : ''}`}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`truncate text-[12px] font-medium ${
                                  isDone ? 'line-through text-white/50' : 'text-white'
                                }`}
                              >
                                {ev.title}
                              </span>
                              {isInProgress && (
                                <span className="shrink-0 rounded bg-amber-400/20 px-1 py-0.2 text-[9px] font-semibold text-amber-200">
                                  In Progress
                                </span>
                              )}
                              {isDone && (
                                <span className="shrink-0 rounded bg-emerald-400/20 px-1 py-0.2 text-[9px] font-semibold text-emerald-200">
                                  Done
                                </span>
                              )}
                            </div>
                            <div className="font-mono text-[10.5px] tabular-nums text-white/70">
                              {ev.startTime} – {ev.endTime} • {ev.category}
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-0.5">
                          {ev.joinUrl && (
                            <button
                              type="button"
                              onClick={() => {
                                void invoke('launch_app_target', {
                                  target: ev.joinUrl,
                                  args: [],
                                }).catch(() => {});
                              }}
                              title="Join meeting"
                              className="mr-0.5 flex cursor-pointer items-center gap-0.5 rounded-md bg-white/15 px-1.5 py-0.5 text-[10px] font-medium text-sky-200 hover:bg-white/25"
                            >
                              <ExternalLink className="h-2.5 w-2.5" />
                              <span>Join</span>
                            </button>
                          )}
                          {ev.source === 'local' && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  void updateCalendarEvent(ev.id, {
                                    status: isDone ? 'pending' : 'done',
                                  })
                                }
                                title={isDone ? 'Mark as pending' : 'Mark as done'}
                                className={`cursor-pointer rounded p-1 transition-colors ${
                                  isDone
                                    ? 'text-emerald-300 bg-emerald-500/20'
                                    : 'text-white/55 hover:bg-emerald-500/20 hover:text-emerald-300'
                                }`}
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void updateCalendarEvent(ev.id, {
                                    status: isInProgress ? 'pending' : 'in_progress',
                                  })
                                }
                                title={isInProgress ? 'Clear in progress' : 'Mark in progress'}
                                className={`cursor-pointer rounded p-1 transition-colors ${
                                  isInProgress
                                    ? 'text-amber-300 bg-amber-500/20'
                                    : 'text-white/55 hover:bg-amber-500/20 hover:text-amber-300'
                                }`}
                              >
                                <Clock className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (isMoving) {
                                    setMovingEventId(null);
                                  } else {
                                    setMovingEventId(ev.id);
                                    setMoveDateDraft(ev.date);
                                  }
                                }}
                                title="Move to another date"
                                className={`cursor-pointer rounded p-1 transition-colors ${
                                  isMoving
                                    ? 'text-sky-300 bg-sky-500/20'
                                    : 'text-white/55 hover:bg-sky-500/20 hover:text-sky-300'
                                }`}
                              >
                                <CalendarDays className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void deleteCalendarEvent(ev.id)}
                                title="Delete event"
                                className="cursor-pointer rounded p-1 text-white/35 opacity-0 transition-opacity hover:text-red-300 group-hover:opacity-100"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {isMoving && (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (!moveDateDraft) return;
                            void updateCalendarEvent(ev.id, { date: moveDateDraft }).then(() => {
                              setMovingEventId(null);
                              setSelectedDate(moveDateDraft);
                            });
                          }}
                          className="mt-1.5 flex items-center gap-1.5 pl-4"
                        >
                          <input
                            type="date"
                            value={moveDateDraft}
                            onChange={(e) => setMoveDateDraft(e.target.value)}
                            style={{
                              background: 'oklch(0.26 0.016 250)',
                              border: '1px solid oklch(1 0 0 / 0.16)',
                            }}
                            className="rounded-md px-2 py-0.5 font-mono text-[10px] text-white"
                          />
                          <button
                            type="submit"
                            className="cursor-pointer rounded-md bg-[var(--accent-active)] px-2 py-0.5 text-[10px] font-semibold text-[oklch(0.14_0.02_250)]"
                          >
                            Move
                          </button>
                          <button
                            type="button"
                            onClick={() => setMovingEventId(null)}
                            className="cursor-pointer rounded-md px-1.5 py-0.5 text-[10px] text-white/60 hover:text-white"
                          >
                            Cancel
                          </button>
                        </form>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </WidgetPopoverShell>
    </div>
  );
};
