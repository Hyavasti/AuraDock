import React, { useEffect, useState } from 'react';
import { ExternalLink, Plus, Trash2 } from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { useTelemetryStore } from '../../store/useTelemetryStore';
import { WidgetPopoverShell } from './WidgetPopoverShell';
import { GmailIcon } from './BrandIcons';

interface GmailWidgetProps {
  isVertical?: boolean;
}

interface SavedGmailAccount {
  id: string;
  label: string;
  unreadCount: number;
}

const GMAIL_ACCOUNTS_KV = 'auradock_gmail_accounts_v2';

export const GmailWidget: React.FC<GmailWidgetProps> = ({ isVertical = false }) => {
  const { activePopover, setActivePopover } = useTelemetryStore();

  const isOpen = activePopover === 'gmail';
  const [accounts, setAccounts] = useState<SavedGmailAccount[]>([]);
  const [newLabel, setNewLabel] = useState('');

  useEffect(() => {
    void invoke<string | null>('load_kv_state', { key: GMAIL_ACCOUNTS_KV })
      .then((raw) => {
        if (raw) {
          const parsed = JSON.parse(raw) as SavedGmailAccount[];
          if (Array.isArray(parsed)) setAccounts(parsed);
        }
      })
      .catch(() => {});

    let unlisten: (() => void) | undefined;
    void listen<{ accountKey: string; unreadCount: number }>(
      'gmail-unread-updated',
      (event) => {
        const { accountKey, unreadCount } = event.payload;
        setAccounts((prev) => {
          const next = prev.map((a) =>
            a.id === accountKey ? { ...a, unreadCount } : a
          );
          void invoke('save_kv_state', {
            key: GMAIL_ACCOUNTS_KV,
            payload: JSON.stringify(next),
          }).catch(() => {});
          return next;
        });
      }
    ).then((fn) => {
      unlisten = fn;
    });

    return () => {
      unlisten?.();
    };
  }, []);

  const persistAccounts = async (next: SavedGmailAccount[]) => {
    setAccounts(next);
    await invoke('save_kv_state', {
      key: GMAIL_ACCOUNTS_KV,
      payload: JSON.stringify(next),
    }).catch(() => {});
  };

  const handleAddAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = newLabel.trim() || `Gmail ${accounts.length + 1}`;
    const id = `gmail-${Date.now()}`;
    const next = [...accounts, { id, label, unreadCount: 0 }];
    setNewLabel('');
    await persistAccounts(next);

    await invoke('open_service_login_window', {
      service: 'Gmail',
      url: 'https://mail.google.com/mail/u/0/#inbox',
      accountKey: id,
      accountLabel: label,
    }).catch(() => {});
  };

  const handleOpenAccount = async (acc: SavedGmailAccount) => {
    await invoke('open_service_login_window', {
      service: 'Gmail',
      url: 'https://mail.google.com/mail/u/0/#inbox',
      accountKey: acc.id,
      accountLabel: acc.label,
    }).catch(() => {});
  };

  const handleRemoveAccount = async (id: string) => {
    await persistAccounts(accounts.filter((a) => a.id !== id));
  };

  const totalUnread = accounts.reduce((sum, a) => sum + (a.unreadCount || 0), 0);

  return (
    <div className="relative flex items-center">
      <button
        type="button"
        title={
          accounts.length > 0
            ? `Gmail — ${totalUnread} unread across ${accounts.length} account${accounts.length > 1 ? 's' : ''}`
            : 'Gmail Accounts'
        }
        onClick={() => void setActivePopover('gmail')}
        className={`relative flex cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-white/10 ${
          isVertical ? 'h-11 w-11 flex-col gap-0.5' : 'h-7 gap-1.5 px-2'
        }`}
      >
        <GmailIcon className="h-3.5 w-3.5 shrink-0 text-sky-300" />
        <span className="font-mono text-[10.5px] font-medium tabular-nums text-[var(--text-primary)]">
          {totalUnread > 0 ? totalUnread : 'Mail'}
        </span>
        {totalUnread > 0 && (
          <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
        )}
      </button>

      <WidgetPopoverShell
        open={isOpen}
        title="Gmail Accounts"
        subtitle={`${totalUnread} UNREAD`}
        widthClass="w-80"
      >
        <div className="space-y-3 text-[11px]">
          <form onSubmit={(e) => void handleAddAccount(e)} className="flex items-center gap-1.5">
            <input
              type="text"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="Account label (e.g. Work, Personal)..."
              style={{
                background: 'oklch(0.24 0.015 250 / 0.55)',
                border: '1px solid oklch(1 0 0 / 0.16)',
              }}
              className="min-w-0 flex-1 rounded-lg px-2.5 py-1.5 text-[11px] text-white placeholder:text-white/50 focus:border-[var(--accent-active)] focus:outline-none"
            />
            <button
              type="submit"
              className="flex shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-[var(--accent-active)] px-2.5 py-1.5 text-[11px] font-semibold text-[oklch(0.14_0.02_250)] transition-opacity hover:opacity-90"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add</span>
            </button>
          </form>

          {accounts.length === 0 ? (
            <div className="py-2 text-center text-[11px] text-white/75">
              Click <strong>Add</strong> to open a separate Gmail login window. Each account keeps its own session and live unread badge.
            </div>
          ) : (
            <div className="max-h-48 divide-y divide-white/12 overflow-y-auto pr-0.5">
              {accounts.map((acc) => (
                <div
                  key={acc.id}
                  className="flex items-center justify-between gap-2 py-2"
                >
                  <button
                    type="button"
                    onClick={() => void handleOpenAccount(acc)}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left hover:opacity-90"
                  >
                    <GmailIcon className="h-3.5 w-3.5 shrink-0 text-sky-300" />
                    <span className="truncate text-[11.5px] font-medium text-white">
                      {acc.label}
                    </span>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[9.5px] font-semibold tabular-nums ${
                        acc.unreadCount > 0
                          ? 'bg-sky-500/35 text-sky-100 ring-1 ring-sky-400/40'
                          : 'bg-white/10 text-white/70'
                      }`}
                    >
                      {acc.unreadCount} unread
                    </span>
                  </button>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void handleOpenAccount(acc)}
                      title={`Open ${acc.label}`}
                      className="cursor-pointer rounded-md bg-white/10 p-1 text-white/85 hover:bg-white/20 hover:text-white"
                    >
                      <ExternalLink className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRemoveAccount(acc.id)}
                      title="Remove account"
                      className="cursor-pointer rounded-md p-1 text-white/55 hover:bg-red-500/20 hover:text-red-300"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </WidgetPopoverShell>
    </div>
  );
};
