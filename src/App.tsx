import React, { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useDockStore } from "./store/useDockStore";
import { DockContainer } from "./components/dock/DockContainer";
import { AddAppModal } from "./components/modals/AddAppModal";
import { DockPosition } from "./types/dock";

const ANCHOR_ROWS: { label: string; items: { value: DockPosition; short: string }[] }[] = [
  {
    label: "Top",
    items: [
      { value: "top-left", short: "Left" },
      { value: "top", short: "Center" },
      { value: "top-right", short: "Right" },
    ],
  },
  {
    label: "Bottom",
    items: [
      { value: "bottom-left", short: "Left" },
      { value: "bottom", short: "Center" },
      { value: "bottom-right", short: "Right" },
    ],
  },
  {
    label: "Left",
    items: [
      { value: "left-top", short: "Top" },
      { value: "left", short: "Center" },
      { value: "left-bottom", short: "Bottom" },
    ],
  },
  {
    label: "Right",
    items: [
      { value: "right-top", short: "Top" },
      { value: "right", short: "Center" },
      { value: "right-bottom", short: "Bottom" },
    ],
  },
];

interface NumericStepperProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  signed?: boolean;
  onChange: (nextValue: number) => void;
}

const NumericStepper: React.FC<NumericStepperProps> = ({
  label,
  value,
  min,
  max,
  step,
  unit = "px",
  signed = false,
  onChange,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [isAdjusting, setIsAdjusting] = useState(false);
  const [draft, setDraft] = useState(String(value));

  const inputRef = useRef<HTMLInputElement>(null);
  const holdTimer = useRef<number | null>(null);
  const repeatInterval = useRef<number | null>(null);
  const activeHintTimer = useRef<number | null>(null);

  useEffect(() => {
    if (!isEditing) {
      setDraft(String(value));
    }
  }, [value, isEditing]);

  const stopHold = () => {
    if (holdTimer.current) window.clearTimeout(holdTimer.current);
    if (repeatInterval.current) window.clearInterval(repeatInterval.current);
    holdTimer.current = null;
    repeatInterval.current = null;
  };

  useEffect(() => {
    return () => {
      stopHold();
      if (activeHintTimer.current) window.clearTimeout(activeHintTimer.current);
    };
  }, []);

  const flashAdjustHint = () => {
    setIsAdjusting(true);
    if (activeHintTimer.current) window.clearTimeout(activeHintTimer.current);
    activeHintTimer.current = window.setTimeout(() => {
      setIsAdjusting(false);
    }, 1400);
  };

  const clampAndCommit = (raw: string) => {
    const parsed = Number.parseInt(raw.replace(/[^\d-]/g, ""), 10);
    if (!Number.isNaN(parsed)) {
      onChange(Math.max(min, Math.min(max, parsed)));
    }
    setIsEditing(false);
  };

  const startHold = (delta: number) => {
    const nextInitial = Math.max(min, Math.min(max, value + delta));
    if (nextInitial === value) {
      flashAdjustHint();
      return;
    }
    flashAdjustHint();
    onChange(nextInitial);
    stopHold();

    let current = nextInitial;
    holdTimer.current = window.setTimeout(() => {
      repeatInterval.current = window.setInterval(() => {
        const stepped = Math.max(min, Math.min(max, current + delta));
        if (stepped === current) {
          stopHold();
          return;
        }
        current = stepped;
        flashAdjustHint();
        onChange(current);
      }, 65);
    }, 300);
  };

  const formattedValue =
    signed && value > 0 ? `+${value}${unit}` : `${value}${unit}`;
  const showLimitNote = isEditing || isAdjusting;

  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-[var(--text-secondary)]">{label}</span>

        <div
          className={`flex items-center gap-0.5 rounded-[9px] border bg-[oklch(0.15_0.01_250)] p-0.5 transition-colors ${
            showLimitNote
              ? "border-[var(--accent-active)]"
              : "border-[var(--border-hairline)]"
          }`}
        >
          <button
            type="button"
            disabled={value <= min}
            onMouseDown={() => startHold(-step)}
            onMouseUp={stopHold}
            onMouseLeave={stopHold}
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-[6px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-pill-hover)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>

          {isEditing ? (
            <input
              ref={inputRef}
              type="text"
              inputMode="numeric"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={() => clampAndCommit(draft)}
              onKeyDown={(e) => {
                if (e.key === "Enter") clampAndCommit(draft);
                if (e.key === "Escape") {
                  setDraft(String(value));
                  setIsEditing(false);
                }
              }}
              className="w-[54px] bg-transparent px-1 text-center text-[11px] font-medium tabular-nums text-[var(--text-primary)] outline-none"
            />
          ) : (
            <button
              type="button"
              onClick={() => {
                setDraft(String(value));
                setIsEditing(true);
                window.setTimeout(() => {
                  inputRef.current?.focus();
                  inputRef.current?.select();
                }, 10);
              }}
              title="Click to type exact value"
              className="min-w-[54px] cursor-text px-1 text-center text-[11px] font-medium tabular-nums text-[var(--text-primary)] hover:text-[var(--accent-active)]"
            >
              {formattedValue}
            </button>
          )}

          <button
            type="button"
            disabled={value >= max}
            onMouseDown={() => startHold(step)}
            onMouseUp={stopHold}
            onMouseLeave={stopHold}
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-[6px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-pill-hover)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {showLimitNote && (
        <span className="text-right text-[10px] tabular-nums text-[var(--accent-active)]">
          Limit: {signed && min > 0 ? `+${min}` : min}
          {unit} to {signed && max > 0 ? `+${max}` : max}
          {unit}
        </span>
      )}
    </div>
  );
};

export const App: React.FC = () => {
  const hydrate = useDockStore((s) => s.hydrate);
  const activeModal = useDockStore((s) => s.activeModal);
  const setActiveModal = useDockStore((s) => s.setActiveModal);
  const settings = useDockStore((s) => s.settings);
  const updateSettings = useDockStore((s) => s.updateSettings);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const baseEdge = settings.position.split("-")[0];
  const alignPart = settings.position.split("-")[1];
  const isVertical = baseEdge === "left" || baseEdge === "right";
  const dockScale = settings.dockScale ?? 100;
  const pillOffsetPx = Math.round(62 * (dockScale / 100)) + 14;

  const minAxis = alignPart === "left" || alignPart === "top" ? 0 : -120;
  const maxAxis = alignPart === "right" || alignPart === "bottom" ? 0 : 120;

  const alignClass =
    baseEdge === "bottom" || baseEdge === "top"
      ? alignPart === "left"
        ? "left-3"
        : alignPart === "right"
          ? "right-3"
          : "left-1/2 -translate-x-1/2"
      : alignPart === "top"
        ? "top-3"
        : alignPart === "bottom"
          ? "bottom-3"
          : "top-1/2 -translate-y-1/2";

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-transparent">
      <DockContainer />
      <AddAppModal />

      {activeModal === "settings" && (
        <div
          style={{
            background: "var(--surface-popover)",
            border: "1px solid var(--border-hairline-strong)",
            [baseEdge]: `${pillOffsetPx}px`,
          }}
          className={`fixed z-50 w-72 rounded-[18px] p-3.5 shadow-2xl backdrop-blur-xl transition-[bottom,top,left,right] duration-200 ease-out ${alignClass}`}
        >
          <div className="flex items-center justify-between border-b border-[var(--divider-hairline)] pb-2">
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              Dock Preferences
            </span>
            <button
              type="button"
              onClick={() => setActiveModal(null)}
              className="cursor-pointer text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              Done
            </button>
          </div>

          <div className="mt-2.5 flex flex-col gap-2.5 text-xs">
            {/* 12-Anchor Edge & Corner Grid */}
            <div className="flex flex-col gap-1">
              <span className="text-[11px] text-[var(--text-secondary)]">
                Snap Location (or drag dock background)
              </span>
              <div className="flex flex-col gap-1 rounded-[10px] bg-[oklch(0.15_0.01_250)] p-1.5">
                {ANCHOR_ROWS.map((row) => (
                  <div key={row.label} className="grid grid-cols-4 items-center gap-1">
                    <span className="pl-1 text-[10px] font-medium text-[var(--text-muted)]">
                      {row.label}
                    </span>
                    {row.items.map((item) => {
                      const active = settings.position === item.value;
                      return (
                        <button
                          key={item.value}
                          type="button"
                          onClick={() =>
                            updateSettings({
                              position: item.value,
                              axisOffset: 0,
                            })
                          }
                          className={`cursor-pointer rounded-[6px] py-1 text-[10px] font-medium transition-colors ${
                            active
                              ? "bg-[var(--accent-active)] text-[oklch(0.14_0.02_250)]"
                              : "text-[var(--text-secondary)] hover:bg-[var(--surface-pill-hover)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          {item.short}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>

            {/* Dock Size (75% to 135%) */}
            <NumericStepper
              label="Dock Size"
              value={dockScale}
              min={75}
              max={135}
              step={5}
              unit="%"
              onChange={(nextScale) => updateSettings({ dockScale: nextScale })}
            />

            {/* Edge Distance (4px to 48px) */}
            <NumericStepper
              label="Edge Distance"
              value={settings.edgeOffset}
              min={4}
              max={48}
              step={2}
              onChange={(edgeOffset) => updateSettings({ edgeOffset })}
            />

            {/* Minor Fine Offset (dynamically bounded by corner edge limit) */}
            <NumericStepper
              label={isVertical ? "Fine Vertical Offset" : "Fine Horizontal Offset"}
              value={settings.axisOffset}
              min={minAxis}
              max={maxAxis}
              step={5}
              signed
              onChange={(axisOffset) => updateSettings({ axisOffset })}
            />

            {/* Corner Radius (10px to 30px) */}
            <NumericStepper
              label="Corner Radius"
              value={settings.cornerRadius}
              min={10}
              max={30}
              step={2}
              onChange={(cornerRadius) => updateSettings({ cornerRadius })}
            />

            <label className="flex cursor-pointer items-center justify-between pt-0.5 text-[11px] text-[var(--text-secondary)]">
              <span>Reserve Screen Space</span>
              <input
                type="checkbox"
                checked={settings.reserveAppBar}
                onChange={(e) =>
                  updateSettings({ reserveAppBar: e.target.checked })
                }
              />
            </label>
          </div>
        </div>
      )}
    </main>
  );
};

export default App;