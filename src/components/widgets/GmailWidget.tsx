import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ExternalLink,
  LogOut,
  Plus,
  RefreshCw,
  Star,
  Trash2,
} from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { useTelemetryStore } from '../../store/useTelemetryStore';
import type { GmailTab } from '../../types/telemetry';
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

const TABS: { id: GmailTab; label: string }[] = [
  { id: 'unread', label: 'Unread' },
  { id: 'all', label: 'All' },
  { id: 'starred', label: 'Starred' },
];

export const GmailWidget: React.FC<GmailWidgetProps> = ({ isVertical = false }) => {
  const {
    gmail,
    gmailTab,
    activePopover,
    setActivePopover,
    refreshGmail,
    connectGmail,
    disconnectGmail,
    markGmailRead,
  } = useTelemetryStore();

  const isOpen = activePopover === 'gmail';
  const [accounts, setAccounts] = useState<SavedGmailAccount[]>([]);
  const [newLabel, setNewLabel] = useState('');
  const [showApiOAuth, setShowApiOAuth] = useState(false);
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    void invoke<string | null>('load_kv_state', { key: GMAIL_ACCOUNTS_KV })
      .then((raw) => {
        if (raw) {
          const parsed = JSON.parse(raw) as SavedGmailAccount[];
          if (Array.isArray(parsed)) setAccounts(parsed);
        }
      })
      .catch(() => {});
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

  const handleApiConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId.trim() || connecting) return;
    setConnecting(true);
    setAuthError(null);
    try {
      await connectGmail(clientId.trim(), clientSecret.trim() || undefined);
      setClientSecret('');
    } catch (err) {
      setAuthError(String(err).replace(/^Error:\s*/i, '') || 'OAuth sign-in failed');
    } finally {
      setConnecting(false);
    }
  };

  const totalUnread = gmail.connected
    ? gmail.unreadCount
    : accounts.reduce((sum, a) => sum + a.unreadCount, 0);

  return (
    <div className="relative flex items-center">
      <button
        type="button"
        title={
          accounts.length > 0
            ? `Gmail (${accounts.length} account${accounts.length > 1 ? 's' : ''})`
            : 'Gmail Accounts'
        }
        onClick={() => void setActivePopover('gmail')}
        className={`relative flex cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-white/10 ${
          isVertical ? 'h-11 w-11 flex-col gap-0.5' : 'h-7 gap-1.5 px-2'
        }`}
      >
        <GmailIcon className="h-3.5 w-3.5 shrink-0 text-sky-300" />
        <span className="font-mono text-[10.5px] font-medium tabular-nums text-[var(--text-primary)]">
          {gmail.connected
            ? gmail.unreadCount
            : accounts.length > 0
              ? `${accounts.length}`
              : 'Mail'}
        </span>
        {totalUnread > 0 && (
          <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
        )}
      </button>

      <WidgetPopoverShell
        open={isOpen}
        title="Gmail Accounts"
        subtitle={
          gmail.connected
            ? `${gmail.unreadCount} UNREAD`
            : `${accounts.length} LINKED`
        }
        widthClass="w-80"
      >
        <div className="space-y-3 text-[11px]">
          {/* Add New Isolated Gmail Account */}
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

          {/* Saved Gmail Accounts with Unread Bubbles */}
          {accounts.length === 0 ? (
            <div className="py-2 text-center text-[11px] text-white/70">
              Click <strong>Add</strong> to open a separate Gmail login window. Each account keeps its own session.
            </div>
          ) : (
            <div className="max-h-44 divide-y divide-white/12 overflow-y-auto pr-0.5">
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
                    <span className="shrink-0 rounded-full bg-sky-500/30 px-2 py-0.5 font-mono text-[9.5px] font-semibold tabular-nums text-sky-100 ring-1 ring-sky-400/35">
                      {gmail.connected && acc === accounts[0]
                        ? `${gmail.unreadCount} unread`
                        : 'Unread'}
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

          {/* Optional OAuth API Inbox Preview */}
          {!gmail.connected ? (
            <div className="border-t border-white/12 pt-2">
              <button
                type="button"
                onClick={() => setShowApiOAuth((v) => !v)}
                className="flex w-full cursor-pointer items-center justify-between text-[10.5px] font-medium text-white/75 hover:text-white"
              >
                <span>Optional: Live Unread Counter (OAuth API)</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${showApiOAuth ? 'rotate-180' : ''}`}
                />
              </button>

              {showApiOAuth && (
                <form onSubmit={(e) => void handleApiConnect(e)} className="mt-2 space-y-2">
                  {authError && (
                    <div className="rounded-lg border border-red-400/30 bg-red-500/15 px-2 py-1 text-[10px] text-red-200">
                      {authError}
                    </div>
                  )}
                  <input
                    type="text"
                    value={clientId}
                    onChange={(e) => setClientId(e.target.value)}
                    placeholder="Google OAuth Client ID..."
                    style={{
                      background: 'oklch(0.24 0.015 250 / 0.65)',
                      border: '1px solid oklch(1 0 0 / 0.16)',
                    }}
                    className="w-full rounded-lg px-2 py-1 text-[10.5px] text-white focus:outline-none"
                  />
                  <input
                    type="password"
                    value={clientSecret}
                    onChange={(e) => setClientSecret(e.target.value)}
                    placeholder="Client Secret (optional)"
                    style={{
                      background: 'oklch(0.24 0.015 250 / 0.65)',
                      border: '1px solid oklch(1 0 0 / 0.16)',
                    }}
                    className="w-full rounded-lg px-2 py-1 text-[10.5px] text-white focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!clientId.trim() || connecting}
                    className="w-full cursor-pointer rounded-lg bg-white/15 py-1 text-[10.5px] font-semibold text-white hover:bg-white/20 disabled:opacity-40"
                  >
                    {connecting ? 'Authorizing...' : 'Sync Live Unread Count'}
                  </button>
                </form>
              )}
            </div>
          ) : (
            <div className="border-t border-white/12 pt-2">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  {TABS.map((t) => {
                    const active = gmailTab === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => void refreshGmail(t.id)}
                        style={
                          active
                            ? {
                                background: 'var(--accent-active)',
                                color: 'oklch(0.14 0.02 250)',
                              }
                            : undefined
                        }
                        className={`cursor-pointer rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          active ? '' : 'text-white/75 hover:bg-white/10'
                        }`}
                      >
                        {t.label}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void refreshGmail()}
                    className="cursor-pointer rounded p-1 text-white/75 hover:bg-white/10"
                  >
                    <RefreshCw className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void disconnectGmail()}
                    className="cursor-pointer rounded p-1 text-white/75 hover:text-red-300"
                  >
                    <LogOut className="h-3 w-3" />
                  </button>
                </div>
              </div>

              <div className="max-h-40 divide-y divide-white/10 overflow-y-auto pr-0.5">
                {gmail.messages.map((msg) => (
                  <div key={msg.id} className="group py-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1">
                        {msg.isUnread && (
                          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent-active)]" />
                        )}
                        {msg.isStarred && <Star className="h-2.5 w-2.5 shrink-0 text-amber-300" />}
                        <span className="truncate text-[10.5px] font-semibold text-white">
                          {msg.sender}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1 opacity-0 group-hover:opacity-100">
                        {msg.isUnread && (
                          <button
                            type="button"
                            onClick={() => void markGmailRead(msg.id)}
                            className="cursor-pointer rounded p-0.5 text-white/75 hover:text-emerald-300"
                          >
                            <Check className="h-3 w-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            void invoke('open_service_login_window', {
                              service: 'Gmail',
                              url: msg.openUrl,
                              accountKey: accounts[0]?.id ?? 'default',
                            }).catch(() => {})
                          }
                          className="cursor-pointer rounded p-0.5 text-white/75 hover:text-sky-300"
                        >
                          <ExternalLink className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                    <div className="truncate text-[10.5px] text-white/85">{msg.subject}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </WidgetPopoverShell>
    </div>
  );
};
