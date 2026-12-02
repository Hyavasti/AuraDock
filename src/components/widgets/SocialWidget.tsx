import React, { useState } from 'react';
import { Check, Edit3, Pin, RefreshCw, Users, X } from 'lucide-react';
import { useTelemetryStore } from '../../store/useTelemetryStore';
import { WidgetPopoverShell } from './WidgetPopoverShell';

interface SocialWidgetProps {
  isVertical?: boolean;
}

const PLATFORM_LABELS: Record<string, { short: string; name: string; color: string }> = {
  youtube: { short: 'YT', name: 'YouTube', color: 'oklch(0.70 0.19 25)' },
  x: { short: 'X', name: 'X / Twitter', color: 'oklch(0.88 0.01 250)' },
  instagram: { short: 'IG', name: 'Instagram', color: 'oklch(0.74 0.17 345)' },
  tiktok: { short: 'TT', name: 'TikTok', color: 'oklch(0.78 0.14 190)' },
};

function formatCompactCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export const SocialWidget: React.FC<SocialWidgetProps> = ({ isVertical = false }) => {
  const { social, activePopover, setActivePopover, refreshSocial, saveSocialConfig } =
    useTelemetryStore();

  const isOpen = activePopover === 'social';
  const [editing, setEditing] = useState(false);
  const [draftHandles, setDraftHandles] = useState<Record<string, string>>({});
  const [ytApiKey, setYtApiKey] = useState('');

  const pinned =
    social.accounts.find((a) => a.pinned) ??
    social.accounts[0] ?? {
      platform: 'youtube',
      handle: '@Creator',
      followers: 12400,
      delta24h: 0,
      pinned: true,
      isLive: false,
    };

  const pinnedMeta = PLATFORM_LABELS[pinned.platform] ?? {
    short: pinned.platform.toUpperCase(),
    name: pinned.platform,
    color: 'var(--accent-active)',
  };

  const startEditing = () => {
    const map: Record<string, string> = {};
    for (const acc of social.accounts) {
      map[acc.platform] = acc.handle;
    }
    setDraftHandles(map);
    setEditing(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const updated = social.accounts.map((acc) => ({
      platform: acc.platform,
      handle: draftHandles[acc.platform] ?? acc.handle,
      pinned: acc.pinned,
    }));
    await saveSocialConfig(updated, ytApiKey.trim() || undefined);
    setEditing(false);
  };

  const handlePinPlatform = async (platform: string) => {
    const updated = social.accounts.map((acc) => ({
      platform: acc.platform,
      handle: acc.handle,
      pinned: acc.platform === platform,
    }));
    await saveSocialConfig(updated);
  };

  return (
    <div className="relative flex items-center">
      <button
        type="button"
        title={`${pinnedMeta.name}: ${pinned.handle} (${pinned.followers.toLocaleString()})`}
        onClick={() => void setActivePopover('social')}
        className={`flex cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-white/10 ${
          isVertical ? 'h-11 w-11 flex-col gap-0.5' : 'h-7 gap-1.5 px-2'
        }`}
      >
        <Users className="h-3.5 w-3.5 shrink-0 text-rose-300" />
        <span className="font-mono text-[10.5px] font-medium tabular-nums text-[var(--text-primary)]">
          {isVertical
            ? formatCompactCount(pinned.followers)
            : `${pinnedMeta.short} ${formatCompactCount(pinned.followers)}`}
        </span>
      </button>

      <WidgetPopoverShell
        open={isOpen}
        title="Creator Counters"
        subtitle={social.isCached ? 'CACHED' : 'LIVE'}
        widthClass="w-76"
      >
        <div className="mb-2 flex items-center justify-between border-b border-[var(--divider-hairline)] pb-2">
          <span className="text-[11px] text-[var(--text-secondary)]">
            {social.youtubeApiKeySet ? 'YouTube Live API connected' : 'Creator handles'}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => (editing ? setEditing(false) : startEditing())}
              title="Edit handles & API key"
              className="cursor-pointer rounded-lg p-1 text-[var(--text-secondary)] hover:bg-white/10 hover:text-[var(--text-primary)]"
            >
              {editing ? <X className="h-3.5 w-3.5" /> : <Edit3 className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => void refreshSocial()}
              title="Refresh counts"
              className="cursor-pointer rounded-lg p-1 text-[var(--text-secondary)] hover:bg-white/10 hover:text-[var(--text-primary)]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {editing ? (
          <form onSubmit={(e) => void handleSave(e)} className="space-y-2 text-[11px]">
            {social.accounts.map((acc) => {
              const meta = PLATFORM_LABELS[acc.platform] ?? {
                short: acc.platform,
                name: acc.platform,
                color: 'var(--accent-active)',
              };
              return (
                <div key={acc.platform} className="flex items-center gap-2">
                  <span
                    style={{ color: meta.color }}
                    className="w-16 shrink-0 text-[10.5px] font-semibold"
                  >
                    {meta.name}
                  </span>
                  <input
                    type="text"
                    value={draftHandles[acc.platform] ?? acc.handle}
                    onChange={(e) =>
                      setDraftHandles((prev) => ({
                        ...prev,
                        [acc.platform]: e.target.value,
                      }))
                    }
                    style={{
                      background: 'oklch(0.24 0.015 250)',
                      border: '1px solid var(--border-hairline-strong)',
                    }}
                    className="min-w-0 flex-1 rounded-lg px-2 py-1 text-[11px] text-white focus:border-[var(--accent-active)] focus:outline-none"
                  />
                </div>
              );
            })}

            <div className="pt-1">
              <input
                type="password"
                value={ytApiKey}
                onChange={(e) => setYtApiKey(e.target.value)}
                placeholder="Optional YouTube Data API Key..."
                style={{
                  background: 'oklch(0.24 0.015 250)',
                  border: '1px solid var(--border-hairline-strong)',
                }}
                className="w-full rounded-lg px-2 py-1 text-[11px] text-white placeholder:text-white/45 focus:border-[var(--accent-active)] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              className="flex w-full cursor-pointer items-center justify-center gap-1 rounded-lg bg-[var(--accent-active)] py-1.5 text-[11px] font-semibold text-[oklch(0.14_0.02_250)]"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Save Handles</span>
            </button>
          </form>
        ) : (
          <div className="divide-y divide-[var(--divider-hairline)]">
            {social.accounts.map((acc) => {
              const meta = PLATFORM_LABELS[acc.platform] ?? {
                short: acc.platform,
                name: acc.platform,
                color: 'var(--accent-active)',
              };
              return (
                <div
                  key={acc.platform}
                  className="flex items-center justify-between gap-2 py-2"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      style={{ color: meta.color }}
                      className="w-6 shrink-0 font-mono text-[10.5px] font-bold"
                    >
                      {meta.short}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-[11.5px] font-medium text-[var(--text-primary)]">
                        {acc.handle}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)]">
                        {meta.name}
                        {acc.isLive ? ' • Live' : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <div className="text-right">
                      <div className="font-mono text-[11.5px] font-semibold tabular-nums text-[var(--text-primary)]">
                        {acc.followers.toLocaleString()}
                      </div>
                      {acc.delta24h !== 0 && (
                        <div
                          className={`font-mono text-[9.5px] tabular-nums ${
                            acc.delta24h > 0 ? 'text-emerald-300' : 'text-red-300'
                          }`}
                        >
                          {acc.delta24h > 0 ? `+${acc.delta24h}` : acc.delta24h}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => void handlePinPlatform(acc.platform)}
                      title="Pin to island pill"
                      className={`cursor-pointer rounded-lg p-1 transition-colors ${
                        acc.pinned
                          ? 'text-[var(--accent-active)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Pin className="h-3 w-3" />
                    </button>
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
