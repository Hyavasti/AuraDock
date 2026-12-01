import React, { useEffect, useState } from 'react';
import { LogOut, Moon, Power, RotateCcw } from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { useTelemetryStore } from '../../store/useTelemetryStore';
import { WidgetPopoverShell } from './WidgetPopoverShell';

type PendingAction = 'shutdown' | 'restart' | null;

export const StartMenuWidget: React.FC = () => {
  const { activePopover, setActivePopover } = useTelemetryStore();
  const isOpen = activePopover === 'start';
  const [confirmAction, setConfirmAction] = useState<PendingAction>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setConfirmAction(null);
      setErrorMsg(null);
    }
  }, [isOpen]);

  const runPowerAction = async (action: 'sleep' | 'restart' | 'shutdown') => {
    if ((action === 'restart' || action === 'shutdown') && confirmAction !== action) {
      setConfirmAction(action);
      return;
    }

    setErrorMsg(null);
    setConfirmAction(null);
    try {
      await invoke('system_power_action', { action });
      await setActivePopover(null);
    } catch (err) {
      setErrorMsg(String(err).replace(/^Error:\s*/i, '') || 'Power command failed');
    }
  };

  return (
    <div className="relative flex items-center">
      <button
        type="button"
        title="Start / Power Menu (Sleep, Restart, Shut Down, Quit)"
        onClick={() => void setActivePopover('start')}
        className={`flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors ${
          isOpen
            ? 'bg-red-500/25 text-red-200'
            : 'text-red-300/85 hover:bg-red-500/20 hover:text-red-200'
        }`}
      >
        <Power className="h-3.5 w-3.5" />
      </button>

      <WidgetPopoverShell
        open={isOpen}
        title="Power & Start"
        subtitle="SYSTEM"
        widthClass="w-56"
      >
        {errorMsg && (
          <div className="mb-2 rounded-lg border border-red-400/30 bg-red-500/15 px-2.5 py-1.5 text-[10px] text-red-200">
            {errorMsg}
          </div>
        )}

        <div className="flex flex-col gap-1">
          <button
            type="button"
            onClick={() => void runPowerAction('sleep')}
            className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[11.5px] font-medium text-white/90 transition-colors hover:bg-white/10"
          >
            <Moon className="h-3.5 w-3.5 text-sky-300" />
            <span>Sleep</span>
          </button>

          <button
            type="button"
            onClick={() => void runPowerAction('restart')}
            className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-2.5 py-2 text-left text-[11.5px] font-medium transition-colors ${
              confirmAction === 'restart'
                ? 'bg-amber-500/25 text-amber-100 ring-1 ring-amber-400/40'
                : 'text-white/90 hover:bg-white/10'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <RotateCcw className="h-3.5 w-3.5 text-amber-300" />
              <span>{confirmAction === 'restart' ? 'Confirm Restart' : 'Restart'}</span>
            </span>
            {confirmAction === 'restart' && (
              <span className="text-[9.5px] uppercase tracking-wider text-amber-200">Click</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => void runPowerAction('shutdown')}
            className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-2.5 py-2 text-left text-[11.5px] font-medium transition-colors ${
              confirmAction === 'shutdown'
                ? 'bg-red-500/30 text-red-100 ring-1 ring-red-400/45'
                : 'text-white/90 hover:bg-white/10'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Power className="h-3.5 w-3.5 text-red-300" />
              <span>{confirmAction === 'shutdown' ? 'Confirm Shut Down' : 'Shut Down'}</span>
            </span>
            {confirmAction === 'shutdown' && (
              <span className="text-[9.5px] uppercase tracking-wider text-red-200">Click</span>
            )}
          </button>

          <div className="my-1 h-px w-full bg-white/10" />

          <button
            type="button"
            onClick={() => void invoke('quit_dock_cleanly')}
            className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[11.5px] font-medium text-white/70 transition-colors hover:bg-white/10 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Quit AuraDock</span>
          </button>
        </div>
      </WidgetPopoverShell>
    </div>
  );
};
