import React, { useEffect, useState } from 'react';
import { Check, ExternalLink, Plus, Trash2 } from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { useTelemetryStore } from '../../store/useTelemetryStore';
import { WidgetPopoverShell } from './WidgetPopoverShell';
import {
  FacebookIcon,
  InstagramIcon,
  TikTokIcon,
  TwitchIcon,
  YouTubeIcon,
} from './BrandIcons';

export type SocialPlatformId = 'tiktok' | 'facebook' | 'instagram' | 'youtube' | 'twitch';

interface SocialPlatformWidgetProps {
  platform: SocialPlatformId;
  isVertical?: boolean;
}

interface SavedSocialAccount {
  id: string;
  label: string;
  active: boolean;
}

const PLATFORM_META: Record<
  SocialPlatformId,
  {
    name: string;
    Icon: React.FC<{ className?: string }>;
    color: string;
    loginUrl: string;
    homeUrl: string;
  }
> = {
  tiktok: {
    name: 'TikTok',
    Icon: TikTokIcon,
    color: 'oklch(0.80 0.14 190)',
    loginUrl: 'https://www.tiktok.com/login',
    homeUrl: 'https://www.tiktok.com/',
  },
  facebook: {
    name: 'Facebook',
    Icon: FacebookIcon,
    color: 'oklch(0.72 0.16 245)',
    loginUrl: 'https://www.facebook.com/login',
    homeUrl: 'https://www.facebook.com/',
  },
  instagram: {
    name: 'Instagram',
    Icon: InstagramIcon,
    color: 'oklch(0.75 0.18 345)',
    loginUrl: 'https://www.instagram.com/accounts/login/',
    homeUrl: 'https://www.instagram.com/',
  },
  youtube: {
    name: 'YouTube',
    Icon: YouTubeIcon,
    color: 'oklch(0.68 0.21 25)',
    loginUrl: 'https://accounts.google.com/ServiceLogin?service=youtube',
    homeUrl: 'https://www.youtube.com/',
  },
  twitch: {
    name: 'Twitch',
    Icon: TwitchIcon,
    color: 'oklch(0.74 0.18 290)',
    loginUrl: 'https://www.twitch.tv/login',
    homeUrl: 'https://www.twitch.tv/',
  },
};

export const SocialPlatformWidget: React.FC<SocialPlatformWidgetProps> = ({
  platform,
  isVertical = false,
}) => {
  const { activePopover, setActivePopover } = useTelemetryStore();
  const meta = PLATFORM_META[platform];
  const isOpen = activePopover === platform;
  const kvKey = `auradock_social_accounts_${platform}_v2`;

  const [accounts, setAccounts] = useState<SavedSocialAccount[]>([]);
  const [newLabel, setNewLabel] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const BrandIcon = meta.Icon;

  useEffect(() => {
    void invoke<string | null>('load_kv_state', { key: kvKey })
      .then((raw) => {
        if (raw) {
          const parsed = JSON.parse(raw) as SavedSocialAccount[];
          if (Array.isArray(parsed)) setAccounts(parsed);
        }
      })
      .catch(() => {});
  }, [kvKey]);

  const persistAccounts = async (next: SavedSocialAccount[]) => {
    setAccounts(next);
    await invoke('save_kv_state', {
      key: kvKey,
      payload: JSON.stringify(next),
    }).catch(() => {});
  };

  const activeAccount = accounts.find((a) => a.active) ?? accounts[0] ?? null;

  const handleAddAndLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const label = newLabel.trim() || `${meta.name} ${accounts.length + 1}`;
    const id = `${platform}-${Date.now()}`;
    const next = [
      ...accounts.map((a) => ({ ...a, active: false })),
      { id, label, active: true },
    ];
    setNewLabel('');
    await persistAccounts(next);

    try {
      await invoke('open_service_login_window', {
        service: meta.name,
        url: meta.loginUrl,
        accountKey: id,
        accountLabel: label,
      });
    } catch (err) {
      setErrorMsg(String(err));
    }
  };

  const handleSwitchAndOpen = async (acc: SavedSocialAccount) => {
    setErrorMsg(null);
    const next = accounts.map((a) => ({ ...a, active: a.id === acc.id }));
    await persistAccounts(next);
    try {
      await invoke('open_service_login_window', {
        service: meta.name,
        url: meta.homeUrl,
        accountKey: acc.id,
        accountLabel: acc.label,
      });
    } catch (err) {
      setErrorMsg(String(err));
    }
  };

  const handleRemove = async (id: string) => {
    const filtered = accounts.filter((a) => a.id !== id);
    if (filtered.length > 0 && !filtered.some((a) => a.active)) {
      filtered[0] = { ...filtered[0], active: true };
    }
    await persistAccounts(filtered);
  };

  return (
    <div className="relative flex items-center">
      <button
        type="button"
        title={
          activeAccount
            ? `${meta.name}: ${activeAccount.label}`
            : `Sign in to ${meta.name}`
        }
        onClick={() => void setActivePopover(platform)}
        className={`flex cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-white/10 ${
          isVertical ? 'h-11 w-11 flex-col gap-0.5' : 'h-7 gap-1 px-2'
        }`}
      >
        <span style={{ color: meta.color }} className="flex shrink-0 items-center">
          <BrandIcon className="h-3.5 w-3.5" />
        </span>
        {!isVertical && activeAccount && (
          <span className="max-w-[74px] truncate font-mono text-[10px] font-medium text-[var(--text-primary)]">
            {activeAccount.label}
          </span>
        )}
      </button>

      <WidgetPopoverShell
        open={isOpen}
        title={meta.name}
        subtitle={`${accounts.length} SAVED`}
        widthClass="w-76"
      >
        <div className="space-y-3 text-[11px]">
          <form onSubmit={(e) => void handleAddAndLogin(e)} className="flex items-center gap-1.5">
            <input
              type="text"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder={`Account label (optional)...`}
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

          {errorMsg && (
            <div className="rounded-lg bg-red-500/20 px-2.5 py-1.5 text-[10.5px] text-red-200">
              {errorMsg}
            </div>
          )}

          {accounts.length === 0 ? (
            <div className="py-2 text-center text-[11px] text-white/75">
              Click <strong>Add</strong> to open {meta.name} login. Each account keeps its own saved session.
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
                    onClick={() => void handleSwitchAndOpen(acc)}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left hover:opacity-90"
                  >
                    {acc.active ? (
                      <Check className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                    ) : (
                      <span
                        style={{ background: meta.color }}
                        className="h-2 w-2 shrink-0 rounded-full opacity-75"
                      />
                    )}
                    <span className="truncate text-[11.5px] font-medium text-white">
                      {acc.label}
                    </span>
                  </button>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void handleSwitchAndOpen(acc)}
                      title={`Open ${acc.label}`}
                      className="cursor-pointer rounded-md bg-white/10 p-1 text-white/85 hover:bg-white/20 hover:text-white"
                    >
                      <ExternalLink className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRemove(acc.id)}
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
