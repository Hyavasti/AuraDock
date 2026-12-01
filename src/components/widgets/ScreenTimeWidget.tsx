import React from 'react';
import { Clock } from 'lucide-react';
import { useTelemetryStore } from '../../store/useTelemetryStore';
import { WidgetPopoverShell } from './WidgetPopoverShell';

interface ScreenTimeWidgetProps {
  isVertical?: boolean;
}

function formatDuration(totalSeconds: number, compact = false): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  if (compact) {
    return hrs === 0 ? `${mins}m` : `${hrs}h`;
  }
  if (hrs === 0) return `${mins}m`;
  return `${hrs}h ${mins}m`;
}

export const ScreenTimeWidget: React.FC<ScreenTimeWidgetProps> = ({ isVertical = false }) => {
  const { screenTime, activePopover, setActivePopover } = useTelemetryStore();
  const isOpen = activePopover === 'screentime';
  const topSeconds = screenTime.apps[0]?.seconds || 1;

  return (
    <div className="relative flex items-center">
      <button
        type="button"
        title={`Screen Time Today: ${formatDuration(screenTime.totalSeconds)}`}
        onClick={() => setActivePopover('screentime')}
        style={{
          background: 'oklch(0.21 0.014 250 / 0.72)',
          borderColor: 'oklch(1 0 0 / 0.09)',
        }}
        className={`flex items-center justify-center rounded-xl border text-[11px] font-mono tabular-nums cursor-pointer hover:bg-white/10 transition-colors ${
          isVertical ? 'w-11 h-9 flex-col gap-0.5 py-1' : 'gap-1.5 h-9 px-2.5'
        }`}
      >
        <Clock className="w-3.5 h-3.5 text-emerald-300/90 shrink-0" />
        <span className={isVertical ? 'text-[10px] leading-none' : ''}>
          {formatDuration(screenTime.totalSeconds, isVertical)}
        </span>
      </button>

      <WidgetPopoverShell
        open={isOpen}
        title="Screen Time Today"
        subtitle={formatDuration(screenTime.totalSeconds)}
      >
        {screenTime.apps.length === 0 ? (
          <div style={{ color: 'oklch(0.65 0.01 250)' }} className="text-[11px] py-3 text-center">
            Sampling active foreground windows...
          </div>
        ) : (
          <div className="space-y-2.5">
            {screenTime.apps.slice(0, 6).map((app) => {
              const pct = Math.max(6, Math.round((app.seconds / topSeconds) * 100));
              return (
                <div key={app.exeName} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium truncate pr-2">{app.displayName}</span>
                    <span
                      style={{ color: 'oklch(0.72 0.01 250)' }}
                      className="font-mono tabular-nums shrink-0"
                    >
                      {formatDuration(app.seconds)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white/8 overflow-hidden">
                    <div
                      style={{
                        width: `${pct}%`,
                        background: 'oklch(0.72 0.14 165)',
                      }}
                      className="h-full rounded-full"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </WidgetPopoverShell>
    </div>
  );
};