import React, { useEffect, useState } from "react";
import type { DesktopClockStyle, DesktopWidgetConfig } from "../../../types/desktopWidgets";

interface DesktopClockWidgetProps {
  config: DesktopWidgetConfig;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatZoneTime(date: Date, timeZone: string): string {
  return date.toLocaleTimeString(undefined, {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export const DesktopClockWidget: React.FC<DesktopClockWidgetProps> = ({ config }) => {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const style = (config.style as DesktopClockStyle) || "minimal-typography";
  const hours = pad2(now.getHours());
  const minutes = pad2(now.getMinutes());
  const seconds = pad2(now.getSeconds());
  const dateLabel = now.toLocaleDateString(undefined, {
    weekday: "long",
    month: "short",
    day: "numeric",
  });

  if (style === "flip-clock") {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2">
        <div className="flex items-center gap-2">
          {[hours, minutes, seconds].map((unit, idx) => (
            <React.Fragment key={idx}>
              <div className="relative flex h-14 w-14 items-center justify-center rounded-xl border border-white/15 bg-black/55 text-2xl font-bold tracking-tight text-white shadow-inner">
                <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-black/50" />
                <span>{unit}</span>
              </div>
              {idx < 2 && <span className="text-xl font-bold text-white/40">:</span>}
            </React.Fragment>
          ))}
        </div>
        <div className="text-[11px] font-medium tracking-wide text-white/65">{dateLabel}</div>
      </div>
    );
  }

  if (style === "analog-dial") {
    const s = now.getSeconds();
    const m = now.getMinutes();
    const h = now.getHours() % 12;
    const secDeg = s * 6;
    const minDeg = m * 6 + s * 0.1;
    const hrDeg = h * 30 + m * 0.5;

    return (
      <div className="flex h-full items-center justify-center gap-4">
        <svg viewBox="0 0 100 100" className="h-24 w-24 shrink-0">
          <circle
            cx="50"
            cy="50"
            r="46"
            fill="oklch(0.14 0.01 250 / 0.4)"
            stroke="oklch(1 0 0 / 0.25)"
            strokeWidth="2"
          />
          <line
            x1="50"
            y1="50"
            x2="50"
            y2="25"
            stroke="white"
            strokeWidth="3.2"
            strokeLinecap="round"
            transform={`rotate(${hrDeg} 50 50)`}
          />
          <line
            x1="50"
            y1="50"
            x2="50"
            y2="16"
            stroke="white"
            strokeWidth="2.2"
            strokeLinecap="round"
            transform={`rotate(${minDeg} 50 50)`}
          />
          <line
            x1="50"
            y1="58"
            x2="50"
            y2="13"
            stroke="var(--accent-active)"
            strokeWidth="1.4"
            strokeLinecap="round"
            transform={`rotate(${secDeg} 50 50)`}
          />
          <circle cx="50" cy="50" r="3" fill="var(--accent-active)" />
        </svg>
        <div>
          <div className="text-xl font-semibold tracking-tight text-white">
            {hours}:{minutes}
          </div>
          <div className="text-[11px] text-white/65">{dateLabel}</div>
        </div>
      </div>
    );
  }

  if (style === "glass-ring") {
    const secPct = (now.getSeconds() / 60) * 264;
    return (
      <div className="flex h-full items-center justify-center">
        <div className="relative flex h-24 w-24 items-center justify-center">
          <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
            <circle
              cx="50"
              cy="50"
              r="42"
              fill="none"
              stroke="oklch(1 0 0 / 0.12)"
              strokeWidth="5"
            />
            <circle
              cx="50"
              cy="50"
              r="42"
              fill="none"
              stroke="var(--accent-active)"
              strokeWidth="5"
              strokeDasharray="264"
              strokeDashoffset={264 - secPct}
              strokeLinecap="round"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-lg font-bold tracking-tight text-white">
              {hours}:{minutes}
            </span>
            <span className="text-[9.5px] text-white/60">:{seconds}</span>
          </div>
        </div>
      </div>
    );
  }

  if (style === "world-trio") {
    const zones = [
      { label: "Local", time: `${hours}:${minutes}` },
      { label: "Tokyo", time: formatZoneTime(now, "Asia/Tokyo") },
      { label: "London", time: formatZoneTime(now, "Europe/London") },
    ];
    return (
      <div className="grid h-full grid-cols-3 items-center gap-2">
        {zones.map((z) => (
          <div
            key={z.label}
            className="flex flex-col items-center justify-center rounded-xl border border-white/10 bg-white/6 py-2.5"
          >
            <span className="text-[10px] font-medium uppercase tracking-wider text-white/55">
              {z.label}
            </span>
            <span className="mt-1 text-lg font-semibold text-white">{z.time}</span>
          </div>
        ))}
      </div>
    );
  }

  if (style === "neon-cyber") {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-1">
        <div
          style={{
            fontFamily: '"JetBrains Mono", "Geist Mono", monospace',
            textShadow: "0 0 14px var(--accent-active), 0 0 28px var(--accent-active)",
          }}
          className="text-3xl font-bold tracking-[0.16em] text-[var(--accent-active)]"
        >
          {hours}:{minutes}
          <span className="ml-1 text-base opacity-75">{seconds}</span>
        </div>
        <div className="rounded-full border border-[var(--accent-active)]/35 bg-black/40 px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-widest text-white/80">
          {dateLabel}
        </div>
      </div>
    );
  }

  if (style === "vertical-stack") {
    return (
      <div className="flex h-full items-center justify-center gap-4">
        <div className="flex flex-col items-center leading-[0.85] font-extrabold tracking-tighter">
          <span className="text-4xl text-white">{hours}</span>
          <div className="my-1 h-0.5 w-8 rounded-full bg-white/25" />
          <span className="text-4xl text-[var(--accent-active)]">{minutes}</span>
        </div>
        <div className="flex flex-col justify-center border-l border-white/15 pl-3 text-[11px] text-white/75">
          <span className="font-semibold text-white">
            {now.toLocaleDateString(undefined, { weekday: "short" }).toUpperCase()}
          </span>
          <span>{now.toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
          <span className="mt-0.5 font-mono text-[10px] text-white/50">:{seconds}</span>
        </div>
      </div>
    );
  }

  if (style === "binary-dots") {
    const digits = `${hours}${minutes}`.split("").map(Number);
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2">
        <div className="flex items-end gap-2.5">
          {digits.map((d, colIdx) => (
            <div key={colIdx} className="flex flex-col gap-1">
              {[8, 4, 2, 1].map((bit) => {
                const on = (d & bit) !== 0;
                return (
                  <span
                    key={bit}
                    className={`h-2.5 w-2.5 rounded-full transition-colors ${
                      on
                        ? "bg-[var(--accent-active)] shadow-[0_0_8px_var(--accent-active)]"
                        : "bg-white/12"
                    }`}
                  />
                );
              })}
            </div>
          ))}
        </div>
        <div className="font-mono text-[10.5px] tracking-widest text-white/70">
          {hours}:{minutes}:{seconds}
        </div>
      </div>
    );
  }

  if (style === "editorial-serif") {
    return (
      <div className="flex h-full flex-col items-center justify-center text-center">
        <div
          style={{ fontFamily: '"Playfair Display", Georgia, serif' }}
          className="text-4xl font-semibold tracking-tight text-white"
        >
          {hours}
          <span className="mx-0.5 text-[var(--accent-active)]">:</span>
          {minutes}
        </div>
        <div
          style={{ fontFamily: '"Playfair Display", Georgia, serif' }}
          className="mt-1 text-xs italic text-white/75"
        >
          {dateLabel}
        </div>
      </div>
    );
  }

  // minimal-typography (default)
  return (
    <div className="flex h-full flex-col items-start justify-center px-2">
      <div className="flex items-baseline gap-2">
        <span className="text-4xl font-bold tracking-tight text-white">
          {hours}:{minutes}
        </span>
        <span className="text-sm font-medium text-[var(--accent-active)]">:{seconds}</span>
      </div>
      <div className="mt-1 text-xs font-medium tracking-wide text-white/70">
        {dateLabel}
      </div>
    </div>
  );
};
