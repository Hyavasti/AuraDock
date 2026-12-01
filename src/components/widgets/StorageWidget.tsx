import React from 'react';
import { AlertTriangle, HardDrive } from 'lucide-react';
import { useTelemetryStore } from '../../store/useTelemetryStore';
import { WidgetPopoverShell } from './WidgetPopoverShell';

interface StorageWidgetProps {
  isVertical?: boolean;
}

export const StorageWidget: React.FC<StorageWidgetProps> = ({ isVertical = false }) => {
  const { drives, activePopover, setActivePopover } = useTelemetryStore();
  const isOpen = activePopover === 'storage';
  const primary = drives[0];
  const anyLow = drives.some((d) => d.isLow);

  return (
    <div className="relative flex items-center">
      <button
        type="button"
        title={
          primary
            ? `${primary.label} (${primary.letter}): ${primary.freeGb} GB free / ${primary.totalGb} GB`
            : 'Disk Storage'
        }
        onClick={() => setActivePopover('storage')}
        style={{
          background: anyLow
            ? 'oklch(0.28 0.08 35 / 0.78)'
            : 'oklch(0.21 0.014 250 / 0.72)',
          borderColor: anyLow ? 'oklch(0.68 0.16 35 / 0.5)' : 'oklch(1 0 0 / 0.09)',
        }}
        className={`flex items-center justify-center rounded-xl border text-[11px] font-mono tabular-nums cursor-pointer hover:brightness-110 transition-all ${
          isVertical ? 'w-11 h-9 flex-col gap-0.5 py-1' : 'gap-1.5 h-9 px-2.5'
        }`}
      >
        {anyLow ? (
          <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
        ) : (
          <HardDrive className="w-3.5 h-3.5 text-sky-300/90 shrink-0" />
        )}
        <span className={isVertical ? 'text-[10px] leading-none' : ''}>
          {primary
            ? isVertical
              ? `${Math.round(primary.freeGb)}G`
              : `${Math.round(primary.freeGb)} GB`
            : isVertical
              ? '--G'
              : '-- GB'}
        </span>
      </button>

      <WidgetPopoverShell open={isOpen} title="Disk Storage" subtitle={`${drives.length} VOLUMES`}>
        <div className="space-y-3">
          {drives.map((drive) => (
            <div key={drive.letter} className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium">
                  {drive.label} ({drive.letter})
                </span>
                <span
                  style={{ color: drive.isLow ? 'oklch(0.78 0.15 45)' : 'oklch(0.72 0.01 250)' }}
                  className="font-mono tabular-nums"
                >
                  {drive.freeGb} GB free / {drive.totalGb} GB
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/8 overflow-hidden">
                <div
                  style={{
                    width: `${Math.min(100, drive.percentUsed)}%`,
                    background: drive.isLow ? 'oklch(0.72 0.17 40)' : 'oklch(0.70 0.12 240)',
                  }}
                  className="h-full rounded-full"
                />
              </div>
            </div>
          ))}
        </div>
      </WidgetPopoverShell>
    </div>
  );
};