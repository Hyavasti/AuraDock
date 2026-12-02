import React from 'react';
import { Bell, BellOff, ExternalLink, RefreshCw, X } from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { useTelemetryStore } from '../../store/useTelemetryStore';
import { WidgetPopoverShell } from './WidgetPopoverShell';

export const NotificationsWidget: React.FC = () => {
  const {
    hardware,
    notifications,
    activePopover,
    setActivePopover,
    refreshNotifications,
    dismissNotification,
  } = useTelemetryStore();

  const isOpen = activePopover === 'notifications';
  const count = notifications.items.length;

  return (
    <div className="relative flex items-center">
      <button
        type="button"
        title={hardware.dndEnabled ? 'Notifications (Do Not Disturb On)' : 'Notifications'}
        onClick={() => void setActivePopover('notifications')}
        className={`relative flex h-6 w-6 cursor-pointer items-center justify-center rounded-full transition-colors ${
          isOpen
            ? 'bg-sky-400/20 text-sky-300'
            : 'text-white/75 hover:bg-white/10 hover:text-white'
        }`}
      >
        {hardware.dndEnabled ? (
          <BellOff className="h-3.5 w-3.5 text-amber-300" />
        ) : (
          <Bell className="h-3.5 w-3.5" />
        )}
        {count > 0 && !hardware.dndEnabled && (
          <span className="absolute -right-0.5 -top-0.5 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-sky-500 px-1 text-[8.5px] font-bold text-white">
            {count > 9 ? '9+' : count}
          </span>
        )}
      </button>

      <WidgetPopoverShell
        open={isOpen}
        title="Notifications"
        subtitle={hardware.dndEnabled ? 'DND ON' : `${count} NEW`}
        widthClass="w-76"
      >
        <div className="mb-2 flex items-center justify-between border-b border-white/8 pb-2">
          <span className="text-[11px] text-white/65">
            {hardware.dndEnabled ? 'Do Not Disturb is active' : 'Recent Windows notifications'}
          </span>
          <div className="flex items-center gap-1">
            {count > 0 && (
              <button
                type="button"
                onClick={() => {
                  void Promise.all(
                    notifications.items.map((n) => dismissNotification(n.id))
                  );
                }}
                title="Clear all notifications"
                className="cursor-pointer rounded-lg px-2 py-0.5 text-[10px] font-medium text-white/75 transition-colors hover:bg-white/12 hover:text-white"
              >
                Clear All
              </button>
            )}
            <button
              type="button"
              onClick={() => void refreshNotifications()}
              title="Refresh notifications"
              className="cursor-pointer rounded-lg p-1 text-white/60 transition-colors hover:bg-white/10 hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                void invoke('open_action_center').catch(() => {});
                void setActivePopover(null);
              }}
              title="Open Windows Notification Center"
              className="cursor-pointer rounded-lg p-1 text-white/60 transition-colors hover:bg-white/10 hover:text-white"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {!notifications.accessGranted ? (
          <div className="flex flex-col items-center gap-2 py-3 text-center">
            <div className="text-[11px] text-white/60">
              Windows restricted direct toast reading for unpackaged apps.
            </div>
            <button
              type="button"
              onClick={() => {
                void invoke('open_action_center').catch(() => {});
                void setActivePopover(null);
              }}
              className="cursor-pointer rounded-full bg-sky-500/25 px-3 py-1.5 text-[11px] font-medium text-sky-200 transition-colors hover:bg-sky-500/35"
            >
              Open Windows Notifications
            </button>
          </div>
        ) : notifications.items.length === 0 ? (
          <div className="py-4 text-center text-[11px] text-white/50">
            No unread notifications.
          </div>
        ) : (
          <div className="max-h-56 space-y-1.5 overflow-y-auto pr-0.5">
            {notifications.items.map((item) => (
              <div
                key={item.id}
                className="group relative rounded-xl bg-white/5 px-2.5 py-2 transition-colors hover:bg-white/8"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-sky-300/90">
                    {item.appName}
                  </span>
                  <button
                    type="button"
                    onClick={() => void dismissNotification(item.id)}
                    title="Dismiss"
                    className="cursor-pointer rounded p-0.5 text-white/40 opacity-0 transition-opacity hover:bg-white/10 hover:text-white group-hover:opacity-100"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
                <div className="mt-0.5 truncate text-[11.5px] font-medium text-white">
                  {item.title}
                </div>
                {item.body && (
                  <div className="mt-0.5 line-clamp-2 text-[10.5px] text-white/65">
                    {item.body}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </WidgetPopoverShell>
    </div>
  );
};
