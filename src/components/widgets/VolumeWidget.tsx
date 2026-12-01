import React, { useRef } from 'react';
import { Volume1, Volume2, VolumeX } from 'lucide-react';
import { useTelemetryStore } from '../../store/useTelemetryStore';
import { WidgetPopoverShell } from './WidgetPopoverShell';

export const VolumeWidget: React.FC = () => {
  const { volume, activePopover, setActivePopover, setVolume } = useTelemetryStore();
  const isOpen = activePopover === 'volume';
  const trackRef = useRef<HTMLDivElement>(null);

  const VolumeIcon = volume.muted || volume.percent === 0
    ? VolumeX
    : volume.percent < 45
      ? Volume1
      : Volume2;

  const updateFromClientY = (clientY: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = 1 - (clientY - rect.top) / Math.max(rect.height, 1);
    const pct = Math.max(0, Math.min(100, Math.round(ratio * 100)));
    void setVolume(pct, pct === 0 ? true : false);
  };

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    updateFromClientY(e.clientY);

    const onMove = (moveEvt: PointerEvent) => {
      updateFromClientY(moveEvt.clientY);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('blur', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('blur', onUp);
  };

  const displayPercent = volume.muted ? 0 : volume.percent;

  return (
    <div className="relative flex items-center">
      <button
        type="button"
        title={`Volume: ${volume.muted ? 'Muted' : `${volume.percent}%`}`}
        onClick={() => void setActivePopover('volume')}
        className={`flex h-7 cursor-pointer items-center gap-1 rounded-full px-2 text-[11px] font-medium transition-colors ${
          isOpen
            ? 'bg-sky-500/20 text-sky-200'
            : 'text-white/80 hover:bg-white/10'
        }`}
      >
        <VolumeIcon className="h-3.5 w-3.5 shrink-0" />
        <span className="font-mono text-[10px] tabular-nums">
          {volume.muted ? 'Mute' : `${volume.percent}%`}
        </span>
      </button>

      <WidgetPopoverShell
        open={isOpen}
        title="Volume"
        subtitle={volume.muted ? 'MUTED' : `${volume.percent}%`}
        widthClass="w-28"
      >
        <div className="flex flex-col items-center gap-3 py-1">
          <span className="font-mono text-xs font-semibold tabular-nums text-white">
            {displayPercent}%
          </span>

          {/* Vertical line slider going up and down */}
          <div
            ref={trackRef}
            onPointerDown={handleTrackPointerDown}
            role="slider"
            aria-label="Master Volume"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={displayPercent}
            className="relative flex h-32 w-8 cursor-ns-resize items-center justify-center touch-none"
          >
            <div className="relative h-full w-1.5 overflow-hidden rounded-full bg-white/15">
              <div
                style={{ height: `${displayPercent}%` }}
                className="absolute bottom-0 left-0 right-0 rounded-full bg-sky-400 transition-[height] duration-75"
              />
            </div>
            <div
              style={{ bottom: `calc(${displayPercent}% - 7px)` }}
              className="pointer-events-none absolute h-3.5 w-3.5 rounded-full border border-white/40 bg-white shadow-md transition-[bottom] duration-75"
            />
          </div>

          <button
            type="button"
            onClick={() => void setVolume(undefined, !volume.muted)}
            className={`flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl py-1.5 text-[11px] font-medium transition-colors ${
              volume.muted
                ? 'bg-red-500/25 text-red-200 hover:bg-red-500/35'
                : 'bg-white/10 text-white/85 hover:bg-white/15'
            }`}
          >
            <VolumeIcon className="h-3.5 w-3.5" />
            <span>{volume.muted ? 'Unmute' : 'Mute'}</span>
          </button>
        </div>
      </WidgetPopoverShell>
    </div>
  );
};
