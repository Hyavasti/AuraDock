import React, { useMemo, useState } from 'react';
import { ArrowRightLeft, Search } from 'lucide-react';
import { useTelemetryStore } from '../../store/useTelemetryStore';
import { WidgetPopoverShell } from './WidgetPopoverShell';

interface CurrencyWidgetProps {
  isVertical?: boolean;
}

const CURRENCY_NAMES: Record<string, string> = {
  USD: 'US Dollar',
  PHP: 'Philippine Peso',
  EUR: 'Euro',
  GBP: 'British Pound',
  JPY: 'Japanese Yen',
  SGD: 'Singapore Dollar',
  AUD: 'Australian Dollar',
  CAD: 'Canadian Dollar',
  KRW: 'South Korean Won',
  INR: 'Indian Rupee',
  CNY: 'Chinese Yuan',
  HKD: 'Hong Kong Dollar',
  TWD: 'Taiwan Dollar',
  THB: 'Thai Baht',
};

export const CurrencyWidget: React.FC<CurrencyWidgetProps> = ({ isVertical = false }) => {
  const { fx, fxAmount, fxFrom, fxTo, activePopover, setActivePopover, setFxPair } =
    useTelemetryStore();
  const [query, setQuery] = useState('');
  const [selectingSide, setSelectingSide] = useState<'from' | 'to'>('to');
  const isOpen = activePopover === 'currency';

  const converted = useMemo(() => {
    const fromRate = fx.rates[fxFrom] || 1;
    const toRate = fx.rates[fxTo] || 1;
    return (fxAmount / fromRate) * toRate;
  }, [fx.rates, fxAmount, fxFrom, fxTo]);

  const filteredCodes = useMemo(() => {
    const q = query.trim().toLowerCase();
    const allCodes = Array.from(new Set([...Object.keys(CURRENCY_NAMES), ...Object.keys(fx.rates)]));
    return allCodes
      .filter((code) => {
        if (!(code in fx.rates)) return false;
        if (!q) return code in CURRENCY_NAMES;
        const label = (CURRENCY_NAMES[code] || '').toLowerCase();
        return code.toLowerCase().includes(q) || label.includes(q);
      })
      .slice(0, 10);
  }, [fx.rates, query]);

  return (
    <div className="relative flex items-center">
      <button
        type="button"
        title={`${fxAmount} ${fxFrom} → ${converted.toLocaleString(undefined, {
          maximumFractionDigits: 2,
        })} ${fxTo}`}
        onClick={() => setActivePopover('currency')}
        style={{
          background: 'oklch(0.21 0.014 250 / 0.72)',
          borderColor: 'oklch(1 0 0 / 0.09)',
        }}
        className={`flex items-center justify-center rounded-xl border text-[11px] font-mono tabular-nums cursor-pointer hover:bg-white/10 transition-colors ${
          isVertical ? 'w-11 h-9 px-1' : 'gap-1.5 h-9 px-2.5'
        }`}
      >
        {isVertical ? (
          <span className="font-semibold text-amber-200">{fxTo}</span>
        ) : (
          <>
            <span className="opacity-75">
              {fxAmount} {fxFrom}
            </span>
            <span className="opacity-45">→</span>
            <span className="font-semibold text-amber-200">
              {converted.toLocaleString(undefined, { maximumFractionDigits: 2 })} {fxTo}
            </span>
          </>
        )}
      </button>

      <WidgetPopoverShell
        open={isOpen}
        title="FX Converter"
        subtitle={fx.isCached ? `CACHED · ${fx.updatedAt}` : `LIVE · ${fx.updatedAt}`}
        widthClass="w-80"
      >
        <div className="space-y-2.5">
          <div className="flex items-center gap-1.5">
            <input
              type="number"
              min="0"
              step="any"
              value={fxAmount}
              onChange={(e) => setFxPair(parseFloat(e.target.value) || 0, fxFrom, fxTo)}
              style={{
                background: 'oklch(0.20 0.012 250)',
                borderColor: 'oklch(1 0 0 / 0.1)',
              }}
              className="w-24 px-2.5 py-1.5 rounded-lg border text-[12px] font-mono tabular-nums focus:outline-none"
            />

            <button
              type="button"
              onClick={() => setSelectingSide('from')}
              title="Change source currency"
              className={`px-2 py-1.5 rounded-lg text-[11px] font-mono font-semibold cursor-pointer transition-colors ${
                selectingSide === 'from'
                  ? 'bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/50'
                  : 'bg-white/8 text-white/85 hover:bg-white/14'
              }`}
            >
              {fxFrom}
            </button>

            <button
              type="button"
              onClick={() => setFxPair(fxAmount, fxTo, fxFrom)}
              className="p-1.5 rounded-lg bg-white/8 hover:bg-white/15 transition-colors cursor-pointer"
              title="Swap currencies"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setSelectingSide('to')}
              title="Change target currency"
              className={`px-2 py-1.5 rounded-lg text-[11px] font-mono font-semibold cursor-pointer transition-colors ${
                selectingSide === 'to'
                  ? 'bg-amber-500/25 text-amber-200 ring-1 ring-amber-400/50'
                  : 'bg-white/8 text-amber-200/85 hover:bg-white/14'
              }`}
            >
              {fxTo}
            </button>
          </div>

          <div
            style={{
              background: 'oklch(0.20 0.012 250)',
              borderColor: 'oklch(1 0 0 / 0.08)',
            }}
            className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border"
          >
            <Search className="w-3.5 h-3.5 opacity-50" />
            <input
              type="text"
              placeholder={
                selectingSide === 'from'
                  ? 'Pick source currency (PHP, USD, JPY)...'
                  : 'Pick target currency (JPY, PHP, EUR)...'
              }
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="bg-transparent text-[11px] w-full focus:outline-none"
            />
          </div>

          <div className="max-h-40 overflow-y-auto divide-y divide-white/6">
            {filteredCodes.map((code) => {
              const isSelected = selectingSide === 'from' ? code === fxFrom : code === fxTo;
              const preview =
                selectingSide === 'from'
                  ? ((fx.rates[fxTo] || 1) / (fx.rates[code] || 1)) * fxAmount
                  : ((fx.rates[code] || 1) / (fx.rates[fxFrom] || 1)) * fxAmount;

              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => {
                    if (selectingSide === 'from') {
                      setFxPair(fxAmount, code, fxTo);
                      setSelectingSide('to');
                    } else {
                      setFxPair(fxAmount, fxFrom, code);
                    }
                  }}
                  className={`w-full flex items-center justify-between py-1.5 px-1.5 text-[11px] rounded transition-colors cursor-pointer ${
                    isSelected ? 'bg-white/10 font-semibold' : 'hover:bg-white/6'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold">{code}</span>
                    <span style={{ color: 'oklch(0.65 0.01 250)' }}>
                      {CURRENCY_NAMES[code] || code}
                    </span>
                  </div>
                  <span className="font-mono tabular-nums">
                    {selectingSide === 'from'
                      ? `${fxAmount} ${code} = ${preview.toLocaleString(undefined, {
                          maximumFractionDigits: 2,
                        })} ${fxTo}`
                      : preview.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </WidgetPopoverShell>
    </div>
  );
};