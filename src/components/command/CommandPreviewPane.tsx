import React from 'react';
import {
  Copy,
  ExternalLink,
  Pin,
  Play,
  Sparkles,
} from 'lucide-react';
import type { CommandResultItem } from '../../types/command';

interface CommandPreviewPaneProps {
  item: CommandResultItem | null;
  onExecute: (item: CommandResultItem) => void;
  onPinApp?: (item: CommandResultItem) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const CommandPreviewPane: React.FC<CommandPreviewPaneProps> = ({
  item,
  onExecute,
  onPinApp,
}) => {
  if (!item) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-4 text-center text-[11.5px] text-white/50">
        Select an item on the left to inspect its details and quick actions.
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col justify-between p-3 text-[11.5px]">
      <div className="space-y-3 overflow-y-auto">
        <div className="flex items-center gap-2.5 border-b border-white/10 pb-2.5">
          {item.iconDataUrl && (
            <img
              src={item.iconDataUrl}
              alt=""
              className="h-9 w-9 shrink-0 rounded-xl object-contain"
            />
          )}
          <div className="min-w-0">
            <div className="truncate text-[13px] font-semibold text-white">{item.title}</div>
            <div className="truncate font-mono text-[10px] text-white/60">{item.badge}</div>
          </div>
        </div>

        {item.kind === 'eval' && item.evalResult && (
          <div className="space-y-2 rounded-xl border border-white/12 bg-white/6 p-3">
            <div className="text-[10.5px] text-white/65">{item.evalResult.label}</div>
            <div className="font-mono text-[22px] font-bold tabular-nums text-sky-300">
              {item.evalResult.value}
            </div>
            <div className="text-[10.5px] text-white/60">{item.evalResult.detail}</div>
          </div>
        )}

        {item.kind === 'app' && item.app && (
          <div className="space-y-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-white/55">
              Target Path
            </div>
            <div className="break-all rounded-lg border border-white/10 bg-white/5 p-2 font-mono text-[10px] text-white/80">
              {item.app.target}
            </div>
            <div className="text-[10.5px] text-white/60">
              Source: <span className="text-white/85">{item.app.source}</span>
            </div>
          </div>
        )}

        {item.kind === 'file' && item.file && (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2 rounded-lg border border-white/10 bg-white/5 p-2 font-mono text-[10px] tabular-nums">
              <div>
                <div className="text-white/50">Size</div>
                <div className="text-white/90">{formatBytes(item.file.sizeBytes)}</div>
              </div>
              <div>
                <div className="text-white/50">Modified</div>
                <div className="text-white/90">
                  {item.file.modifiedEpoch
                    ? new Date(item.file.modifiedEpoch * 1000).toLocaleDateString()
                    : '—'}
                </div>
              </div>
            </div>
            <div className="break-all font-mono text-[10px] text-white/60">{item.file.path}</div>
            {item.file.previewSnippet && (
              <pre className="max-h-36 overflow-y-auto whitespace-pre-wrap rounded-lg border border-white/10 bg-white/5 p-2 font-mono text-[10px] text-white/85">
                {item.file.previewSnippet}
              </pre>
            )}
          </div>
        )}

        {item.kind === 'ai' && (
          <div className="space-y-2 rounded-xl border border-sky-400/25 bg-sky-500/10 p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-sky-200">
              <Sparkles className="h-3.5 w-3.5" />
              <span>AI Natural-Language Router</span>
            </div>
            {item.aiIntent ? (
              <div className="space-y-1.5">
                <div className="text-[11.5px] font-medium text-white">
                  {item.aiIntent.summary}
                </div>
                <pre className="overflow-x-auto rounded-lg bg-black/25 p-2 font-mono text-[10px] text-sky-100">
                  {JSON.stringify(
                    { tool: item.aiIntent.tool, params: item.aiIntent.params },
                    null,
                    2
                  )}
                </pre>
                <div className="text-[10px] text-white/60">
                  Provider: {item.aiIntent.providerUsed}
                </div>
              </div>
            ) : (
              <div className="text-[11px] text-white/75">
                Press <strong>Enter</strong> or <strong>Tab</strong> to parse this instruction into a safe AuraDock action.
              </div>
            )}
          </div>
        )}

        {(item.kind === 'toggle' || item.kind === 'system') && (
          <div className="rounded-xl border border-white/10 bg-white/5 p-3 text-[11px] text-white/75">
            {item.subtitle}
          </div>
        )}
      </div>

      <div className="mt-3 flex items-center gap-2 border-t border-white/10 pt-2.5">
        <button
          type="button"
          onClick={() => onExecute(item)}
          className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-active)] px-3 py-1.5 text-[11px] font-semibold text-[oklch(0.14_0.02_250)] hover:opacity-90"
        >
          {item.kind === 'eval' ? (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>Copy Result</span>
            </>
          ) : item.kind === 'file' ? (
            <>
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Open File</span>
            </>
          ) : item.kind === 'app' ? (
            <>
              <Play className="h-3.5 w-3.5" />
              <span>Open App</span>
            </>
          ) : item.kind === 'ai' ? (
            <>
              <Sparkles className="h-3.5 w-3.5" />
              <span>Run AI Action</span>
            </>
          ) : (
            <>
              <Play className="h-3.5 w-3.5" />
              <span>Toggle</span>
            </>
          )}
        </button>

        {item.kind === 'app' && onPinApp && (
          <button
            type="button"
            onClick={() => onPinApp(item)}
            className="flex cursor-pointer items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-white/20"
          >
            <Pin className="h-3.5 w-3.5" />
            <span>Pin</span>
          </button>
        )}
      </div>
    </div>
  );
};
