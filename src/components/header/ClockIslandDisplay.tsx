import React, { useEffect, useState } from "react";
import type { ClockDesignId } from "../../types/dock";

interface ClockIslandDisplayProps {
  design?: ClockDesignId;
  weatherTemp?: number;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export const ClockIslandDisplay: React.FC<ClockIslandDisplayProps> = ({
  design = "minimal-digital",
  weatherTemp,
}) => {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const intervalMs = design === "analog-glass" ? 1000 : 15000;
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [design]);

  const hours = pad2(now.getHours());
  const minutes = pad2(now.getMinutes());
  const seconds = now.getSeconds();
  const shortDay = now.toLocaleDateString(undefined, { weekday: "short" });
  const shortDate = now.toLocaleDateString(undefined, { month: "short", day: "numeric" });

  if (design === "stacked-hero") {
    return (
      <div
        title={`${shortDay}, ${shortDate} ${hours}:${minutes}`}
        className="flex items-center gap-1.5 px-1.5"
      >
        <div className="flex flex-col items-center leading-[0.88] font-bold tracking-tight text-[var(--text-primary)]">
          <span className="text-[11px]">{hours}</span>
          <span className="text-[11px] text-[var(--accent-active)]">{minutes}</span>
        </div>
        <span className="text-[9.5px] font-medium text-white/60">{shortDay}</span>
      </div>
    );
  }

  if (design === "analog-glass") {
    const secDeg = seconds * 6;
    const minDeg = now.getMinutes() * 6 + seconds * 0.1;
    const hrDeg = (now.getHours() % 12) * 30 + now.getMinutes() * 0.5;

    return (
      <div
        title={`${shortDay}, ${shortDate} ${hours}:${minutes}`}
        className="flex items-center gap-1.5 px-1.5"
      >
        <svg
          viewBox="0 0 24 24"
          className="h-5.5 w-5.5 shrink-0 rounded-full border border-white/25 bg-white/8"
          aria-label={`${hours}:${minutes}`}
        >
          <circle cx="12" cy="12" r="1.2" fill="var(--accent-active)" />
          <line
            x1="12"
            y1="12"
            x2="12"
            y2="6.8"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            transform={`rotate(${hrDeg} 12 12)`}
          />
          <line
            x1="12"
            y1="12"
            x2="12"
            y2="4.6"
            stroke="currentColor"
            strokeWidth="1.3"
            strokeLinecap="round"
            transform={`rotate(${minDeg} 12 12)`}
          />
          <line
            x1="12"
            y1="13.5"
            x2="12"
            y2="3.8"
            stroke="var(--accent-active)"
            strokeWidth="0.9"
            strokeLinecap="round"
            transform={`rotate(${secDeg} 12 12)`}
          />
        </svg>
        <span className="whitespace-nowrap text-[10.5px] font-medium text-white/80">
          {hours}:{minutes}
        </span>
      </div>
    );
  }

  if (design === "split-pill") {
    return (
      <div className="flex items-center gap-1 px-1">
        <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[9.5px] font-medium text-white/75">
          {shortDay} {now.getDate()}
        </span>
        <span className="rounded-full bg-white/14 px-1.5 py-0.5 text-[10.5px] font-semibold tabular-nums text-[var(--text-primary)]">
          {hours}:{minutes}
        </span>
        {typeof weatherTemp === "number" && (
          <span className="rounded-full bg-[var(--accent-active)]/20 px-1.5 py-0.5 text-[9.5px] font-semibold text-[var(--accent-active)]">
            {weatherTemp}°
          </span>
        )}
      </div>
    );
  }

  if (design === "retro-matrix") {
    return (
      <div
        title={`${shortDay}, ${shortDate}`}
        style={{
          fontFamily: '"JetBrains Mono", "Geist Mono", monospace',
          textShadow: "0 0 8px var(--accent-active)",
        }}
        className="flex items-center gap-1.5 rounded-full border border-[var(--accent-active)]/35 bg-black/35 px-2 py-0.5 text-[10.5px] font-bold tracking-[0.14em] text-[var(--accent-active)]"
      >
        <span>
          {hours}:{minutes}
        </span>
      </div>
    );
  }

  // minimal-digital (default)
  return (
    <div
      title={`${shortDay}, ${shortDate}`}
      className="flex items-center gap-1.5 whitespace-nowrap px-1.5 text-[11px] font-medium tabular-nums text-[var(--text-primary)]/90 drop-shadow-sm"
    >
      <span className="text-[10px] text-white/60">{shortDay}</span>
      <span>
        {hours}:{minutes}
      </span>
    </div>
  );
};
