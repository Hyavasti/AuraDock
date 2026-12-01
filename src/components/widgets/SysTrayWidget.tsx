import React from 'react';
import { ChevronUp, AppWindow } from 'lucide-react';
import { useTelemetryStore } from '../../store/useTelemetryStore';
import { WidgetPopoverShell } from './WidgetPopoverShell';

interface SysTrayWidgetProps {
  isVertical?: boolean;
}

export const SysTrayWidget: React.FC<SysTrayWidgetProps> = ({ isVertical = false }) => {
  const { sysTray, activePopover, setActivePopover, triggerTrayClick } = useTelemetryStore();
  const isOpen = activePopover === 'systray';

  return (
    <div className="relative flex items-center">
      <button
        type="button"
        title="System Tray"
        onClick={() => setActivePopover('systray')}
        style={{
          background: 'oklch(0.21 0.014 250 / 0.72)',
          borderColor: 'oklch(1 0 0 / 0.09)',
        }}
        className={`${
          isVertical ? 'w-11' : 'w-8'
        } h-9 rounded-xl border flex items-center justify-center cursor-pointer hover:bg-white/10 transition-colors`}
      >
        <ChevronUp
          className={`w-3.5 h-3.5 transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      <WidgetPopoverShell open={isOpen} title="System Tray" subtitle={`${sysTray.length} APPS`}>
        {sysTray.length === 0 ? (
          <div style={{ color: 'oklch(0.65 0.01 250)' }} className="text-[11px] py-3 text-center">
            No background tray apps detected.
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-1.5">
            {sysTray.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => triggerTrayClick(item, false)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  triggerTrayClick(item, true);
                }}
                style={{
                  background: 'oklch(0.20 0.012 250 / 0.85)',
                  borderColor: 'oklch(1 0 0 / 0.07)',
                }}
                className="flex flex-col items-center justify-center gap-1.5 p-2 rounded-xl border hover:bg-white/10 transition-colors cursor-pointer"
              >
                {item.iconDataUrl ? (
                  <img
                    src={item.iconDataUrl}
                    alt={item.tooltip}
                    className="w-4 h-4 object-contain"
                  />
                ) : (
                  <AppWindow className="w-4 h-4 text-white/80" />
                )}
                <span className="text-[10px] truncate w-full text-center">{item.tooltip}</span>
              </button>
            ))}
          </div>
        )}
      </WidgetPopoverShell>
    </div>
  );
};