import React from 'react';
import {
  Calculator,
  FileText,
  Power,
  SlidersHorizontal,
  Sparkles,
  Terminal,
} from 'lucide-react';
import type { CommandResultItem } from '../../types/command';

interface CommandResultListProps {
  items: CommandResultItem[];
  selectedIndex: number;
  onSelect: (idx: number) => void;
  onExecute: (item: CommandResultItem) => void;
}

export const CommandResultList: React.FC<CommandResultListProps> = ({
  items,
  selectedIndex,
  onSelect,
  onExecute,
}) => {
  if (items.length === 0) {
    return (
      <div className="flex h-full items-center justify-center px-4 text-center text-[12px] text-white/55">
        Type an app name, file, math (`18% of 2450`), currency (`450 usd to php`), or natural language AI command.
      </div>
    );
  }

  return (
    <div className="h-full divide-y divide-white/8 overflow-y-auto pr-1">
      {items.map((item, idx) => {
        const selected = idx === selectedIndex;
        return (
          <button
            key={item.id}
            type="button"
            onMouseEnter={() => onSelect(idx)}
            onClick={() => onExecute(item)}
            style={
              selected
                ? {
                    background: 'oklch(0.78 0.12 230 / 0.18)',
                    borderColor: 'oklch(0.78 0.12 230 / 0.35)',
                  }
                : undefined
            }
            className={`flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors ${
              selected ? 'border' : 'border border-transparent hover:bg-white/8'
            }`}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              {item.iconDataUrl ? (
                <img
                  src={item.iconDataUrl}
                  alt=""
                  className="h-6 w-6 shrink-0 rounded-lg object-contain"
                />
              ) : (
                <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-white/10 text-white/85">
                  {item.kind === 'eval' && <Calculator className="h-3.5 w-3.5 text-sky-300" />}
                  {item.kind === 'file' && <FileText className="h-3.5 w-3.5 text-amber-300" />}
                  {item.kind === 'toggle' && (
                    <SlidersHorizontal className="h-3.5 w-3.5 text-emerald-300" />
                  )}
                  {item.kind === 'ai' && <Sparkles className="h-3.5 w-3.5 text-sky-300" />}
                  {item.kind === 'system' && <Power className="h-3.5 w-3.5 text-red-300" />}
                  {(item.kind === 'app' || item.kind === 'widget') && (
                    <Terminal className="h-3.5 w-3.5 text-white/80" />
                  )}
                </div>
              )}
              <div className="min-w-0">
                <div className="truncate text-[12px] font-medium text-[var(--text-primary)]">
                  {item.title}
                </div>
                <div className="truncate text-[10.5px] text-[var(--text-muted)]">
                  {item.subtitle}
                </div>
              </div>
            </div>

            <span className="shrink-0 rounded-full border border-white/12 bg-white/8 px-2 py-0.5 font-mono text-[9.5px] font-medium text-white/75">
              {item.badge}
            </span>
          </button>
        );
      })}
    </div>
  );
};
