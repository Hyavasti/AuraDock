import React, { useState } from 'react';
import { Check, Edit3, RefreshCw, TrendingDown, TrendingUp, X } from 'lucide-react';
import { useTelemetryStore } from '../../store/useTelemetryStore';
import { WidgetPopoverShell } from './WidgetPopoverShell';

interface MarketsWidgetProps {
  isVertical?: boolean;
}

function formatAssetPrice(price: number): string {
  if (price >= 1000) {
    return `$${price.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
  }
  return `$${price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export const MarketsWidget: React.FC<MarketsWidgetProps> = ({ isVertical = false }) => {
  const { markets, activePopover, setActivePopover, refreshMarkets, saveMarketsWatchlist } =
    useTelemetryStore();

  const isOpen = activePopover === 'markets';
  const [editing, setEditing] = useState(false);
  const [cryptoDraft, setCryptoDraft] = useState('');
  const [stocksDraft, setStocksDraft] = useState('');

  const lead = markets.items[0] ?? {
    symbol: 'BTC',
    name: 'bitcoin',
    kind: 'crypto',
    price: 96420,
    changePct: 2.4,
  };
  const isUp = lead.changePct >= 0;

  const startEditing = () => {
    setCryptoDraft(markets.cryptoIds.join(', '));
    setStocksDraft(markets.stockSymbols.join(', '));
    setEditing(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cryptoIds = cryptoDraft
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const stockSymbols = stocksDraft
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    await saveMarketsWatchlist(cryptoIds, stockSymbols);
    setEditing(false);
  };

  return (
    <div className="relative flex items-center">
      <button
        type="button"
        title={`${lead.symbol}: ${formatAssetPrice(lead.price)} (${isUp ? '+' : ''}${lead.changePct.toFixed(1)}%)`}
        onClick={() => void setActivePopover('markets')}
        className={`flex cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-white/10 ${
          isVertical ? 'h-11 w-11 flex-col gap-0.5' : 'h-7 gap-1.5 px-2'
        }`}
      >
        {isUp ? (
          <TrendingUp className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
        ) : (
          <TrendingDown className="h-3.5 w-3.5 shrink-0 text-red-300" />
        )}
        <span className="font-mono text-[10.5px] font-medium tabular-nums text-[var(--text-primary)]">
          {isVertical
            ? lead.symbol
            : `${lead.symbol} ${formatAssetPrice(lead.price)}`}
        </span>
        {!isVertical && (
          <span
            className={`font-mono text-[10px] font-medium tabular-nums ${
              isUp ? 'text-emerald-300' : 'text-red-300'
            }`}
          >
            {isUp ? `+${lead.changePct.toFixed(1)}%` : `${lead.changePct.toFixed(1)}%`}
          </span>
        )}
      </button>

      <WidgetPopoverShell
        open={isOpen}
        title="Crypto & Stocks"
        subtitle={markets.isCached ? 'CACHED' : 'LIVE'}
        widthClass="w-76"
      >
        <div className="mb-2 flex items-center justify-between border-b border-[var(--divider-hairline)] pb-2">
          <span className="text-[11px] text-[var(--text-secondary)]">
            {markets.items.length} tracked assets
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => (editing ? setEditing(false) : startEditing())}
              title="Edit watchlist"
              className="cursor-pointer rounded-lg p-1 text-[var(--text-secondary)] hover:bg-white/10 hover:text-[var(--text-primary)]"
            >
              {editing ? <X className="h-3.5 w-3.5" /> : <Edit3 className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => void refreshMarkets()}
              title="Refresh quotes"
              className="cursor-pointer rounded-lg p-1 text-[var(--text-secondary)] hover:bg-white/10 hover:text-[var(--text-primary)]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {editing ? (
          <form onSubmit={(e) => void handleSave(e)} className="space-y-2 text-[11px]">
            <div>
              <label className="mb-1 block text-[10px] text-[var(--text-secondary)]">
                Crypto IDs (CoinGecko, comma-separated)
              </label>
              <input
                type="text"
                value={cryptoDraft}
                onChange={(e) => setCryptoDraft(e.target.value)}
                placeholder="bitcoin, ethereum, solana"
                style={{
                  background: 'oklch(0.24 0.015 250)',
                  border: '1px solid var(--border-hairline-strong)',
                }}
                className="w-full rounded-lg px-2.5 py-1.5 text-[11px] text-white focus:border-[var(--accent-active)] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-[10px] text-[var(--text-secondary)]">
                Stock Tickers (comma-separated)
              </label>
              <input
                type="text"
                value={stocksDraft}
                onChange={(e) => setStocksDraft(e.target.value)}
                placeholder="NVDA, AAPL, MSFT"
                style={{
                  background: 'oklch(0.24 0.015 250)',
                  border: '1px solid var(--border-hairline-strong)',
                }}
                className="w-full rounded-lg px-2.5 py-1.5 text-[11px] text-white focus:border-[var(--accent-active)] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              className="flex w-full cursor-pointer items-center justify-center gap-1 rounded-lg bg-[var(--accent-active)] py-1.5 text-[11px] font-semibold text-[oklch(0.14_0.02_250)]"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Save Watchlist</span>
            </button>
          </form>
        ) : (
          <div className="max-h-56 divide-y divide-[var(--divider-hairline)] overflow-y-auto pr-0.5">
            {markets.items.map((item) => {
              const positive = item.changePct >= 0;
              return (
                <div
                  key={`${item.kind}-${item.symbol}`}
                  className="flex items-center justify-between py-2"
                >
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[12px] font-semibold text-[var(--text-primary)]">
                        {item.symbol}
                      </span>
                      <span className="rounded border border-[var(--border-hairline)] px-1 py-0.2 text-[9px] uppercase text-[var(--text-muted)]">
                        {item.kind}
                      </span>
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="font-mono text-[12px] font-semibold tabular-nums text-[var(--text-primary)]">
                      {formatAssetPrice(item.price)}
                    </div>
                    <div
                      className={`font-mono text-[10px] tabular-nums ${
                        positive ? 'text-emerald-300' : 'text-red-300'
                      }`}
                    >
                      {positive
                        ? `+${item.changePct.toFixed(2)}%`
                        : `${item.changePct.toFixed(2)}%`}
                    </div>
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
