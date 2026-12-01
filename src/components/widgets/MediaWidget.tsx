import React from 'react';
import { Disc3, Music2, Pause, Play, SkipBack, SkipForward, Volume2 } from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { useTelemetryStore } from '../../store/useTelemetryStore';
import { WidgetPopoverShell } from './WidgetPopoverShell';

interface MediaWidgetProps {
  isVertical?: boolean;
  islandMode?: boolean;
}

export const MediaWidget: React.FC<MediaWidgetProps> = ({
  isVertical = false,
  islandMode = false,
}) => {
  const { media, activePopover, setActivePopover, sendMediaAction } = useTelemetryStore();
  const isOpen = activePopover === 'media';

  if (!media.hasSession && !islandMode) return null;

  return (
    <div className="relative flex items-center">
      {islandMode ? (
        <div
          onClick={() => void setActivePopover('media')}
          style={{
            background: isOpen ? 'oklch(0.16 0.015 250 / 0.48)' : 'oklch(0.14 0.01 250 / 0.24)',
            borderColor: isOpen ? 'oklch(1 0 0 / 0.16)' : 'oklch(1 0 0 / 0.08)',
            boxShadow: '0 4px 16px oklch(0.04 0.01 250 / 0.16)',
          }}
          className="flex h-8 cursor-pointer items-center gap-2 rounded-full border px-2.5 backdrop-blur-xl transition-all hover:bg-white/10"
        >
          {media.hasSession && media.thumbnailDataUrl ? (
            <img
              src={media.thumbnailDataUrl}
              alt={media.album || media.title}
              className="h-5 w-5 shrink-0 rounded-full object-cover ring-1 ring-white/15"
            />
          ) : (
            <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/10">
              {media.hasSession ? (
                <Disc3 className={`h-3 w-3 text-emerald-400 ${media.isPlaying ? 'animate-spin' : ''}`} />
              ) : (
                <Music2 className="h-3 w-3 text-white/65" />
              )}
            </div>
          )}

          <div className="max-w-[132px] overflow-hidden leading-tight">
            <div className="truncate text-[11px] font-medium text-[var(--text-primary)] drop-shadow-sm">
              {media.hasSession ? media.title || 'Now Playing' : 'Spotify / Media'}
            </div>
            {media.hasSession && media.artist && (
              <div className="truncate text-[9.5px] text-[var(--text-muted)]">
                {media.artist}
              </div>
            )}
          </div>

          {media.hasSession && (
            <button
              type="button"
              aria-label={media.isPlaying ? 'Pause' : 'Play'}
              onClick={(e) => {
                e.stopPropagation();
                void sendMediaAction('toggle');
              }}
              className="flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
            >
              {media.isPlaying ? (
                <Pause className="h-2.5 w-2.5" />
              ) : (
                <Play className="h-2.5 w-2.5 translate-x-[0.5px]" />
              )}
            </button>
          )}
        </div>
      ) : isVertical ? (
        <button
          type="button"
          title={media.title ? `${media.title} — ${media.artist}` : 'Now Playing'}
          onClick={() => void setActivePopover('media')}
          style={{
            background: 'oklch(0.21 0.014 250 / 0.72)',
            borderColor: 'oklch(1 0 0 / 0.09)',
          }}
          className="relative flex h-11 w-11 cursor-pointer items-center justify-center overflow-hidden rounded-[14px] border transition-colors hover:bg-white/10"
        >
          {media.thumbnailDataUrl ? (
            <img
              src={media.thumbnailDataUrl}
              alt={media.album || media.title}
              className="h-full w-full object-cover"
            />
          ) : (
            <Disc3 className={`h-4 w-4 ${media.isPlaying ? 'animate-spin' : ''}`} />
          )}
          {media.isPlaying && (
            <span className="absolute bottom-1 right-1 h-2 w-2 rounded-full bg-emerald-400 ring-1 ring-black/60" />
          )}
        </button>
      ) : (
        <div
          onClick={() => void setActivePopover('media')}
          style={{
            background: 'oklch(0.21 0.014 250 / 0.72)',
            borderColor: 'oklch(1 0 0 / 0.09)',
          }}
          className="flex h-9 cursor-pointer items-center gap-2 rounded-xl border px-2.5 transition-colors hover:bg-white/10"
        >
          {media.thumbnailDataUrl ? (
            <img
              src={media.thumbnailDataUrl}
              alt={media.album || media.title}
              className="h-6 w-6 shrink-0 rounded-md object-cover"
            />
          ) : (
            <div
              style={{ background: 'oklch(0.27 0.02 250)' }}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md"
            >
              <Disc3 className={`h-3.5 w-3.5 ${media.isPlaying ? 'animate-spin' : ''}`} />
            </div>
          )}

          <div className="max-w-[116px] overflow-hidden leading-tight">
            <div className="truncate text-[11px] font-medium">{media.title || 'Media Active'}</div>
            <div style={{ color: 'oklch(0.68 0.01 250)' }} className="truncate text-[10px]">
              {media.artist || 'System Audio'}
            </div>
          </div>

          <button
            type="button"
            aria-label={media.isPlaying ? 'Pause' : 'Play'}
            onClick={(e) => {
              e.stopPropagation();
              void sendMediaAction('toggle');
            }}
            className="cursor-pointer rounded-lg p-1 transition-colors hover:bg-white/15"
          >
            {media.isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>
        </div>
      )}

      <WidgetPopoverShell
        open={isOpen}
        align={islandMode ? 'center' : undefined}
        title={media.appId ? `Now Playing • ${media.appId.split('!')[0]}` : 'Now Playing'}
        subtitle={media.hasSession ? (media.isPlaying ? 'LIVE' : 'PAUSED') : 'IDLE'}
      >
        {media.hasSession ? (
          <>
            <div className="flex items-center gap-3">
              {media.thumbnailDataUrl ? (
                <img
                  src={media.thumbnailDataUrl}
                  alt={media.title}
                  className="h-14 w-14 shrink-0 rounded-xl border border-white/10 object-cover"
                />
              ) : (
                <div
                  style={{ background: 'oklch(0.23 0.016 250)' }}
                  className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl"
                >
                  <Volume2 className="h-6 w-6 opacity-75" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-semibold">{media.title || 'Unknown Track'}</div>
                <div style={{ color: 'oklch(0.72 0.01 250)' }} className="truncate text-[11px]">
                  {media.artist || 'Unknown Artist'}
                </div>
                {media.album && (
                  <div style={{ color: 'oklch(0.58 0.01 250)' }} className="mt-0.5 truncate text-[10px]">
                    {media.album}
                  </div>
                )}
              </div>
            </div>

            <div
              style={{ borderColor: 'oklch(1 0 0 / 0.08)' }}
              className="mt-3 flex items-center justify-center gap-4 border-t pt-2.5"
            >
              <button
                type="button"
                onClick={() => void sendMediaAction('prev')}
                className="cursor-pointer rounded-xl p-2 transition-colors hover:bg-white/10"
              >
                <SkipBack className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => void sendMediaAction('toggle')}
                style={{ background: 'oklch(0.95 0.008 250)', color: 'oklch(0.15 0.012 250)' }}
                className="cursor-pointer rounded-full p-2.5 transition-transform active:scale-95"
              >
                {media.isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => void sendMediaAction('next')}
                className="cursor-pointer rounded-xl p-2 transition-colors hover:bg-white/10"
              >
                <SkipForward className="h-4 w-4" />
              </button>
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center gap-2.5 py-2 text-center">
            <div className="text-[11px] text-white/65">
              No active media session detected. Start playing music in Spotify or your browser.
            </div>
            <button
              type="button"
              onClick={() => {
                void invoke('launch_app_target', { target: 'spotify:', args: [] }).catch(() => {});
                void setActivePopover(null);
              }}
              className="cursor-pointer rounded-full bg-emerald-500/25 px-3.5 py-1.5 text-[11px] font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/35"
            >
              Open Spotify
            </button>
          </div>
        )}
      </WidgetPopoverShell>
    </div>
  );
};
