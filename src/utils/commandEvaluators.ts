import type { InlineEvaluationResult } from '../types/command';

const WORLD_ZONES: Record<string, { label: string; tz: string }> = {
  utc: { label: 'UTC', tz: 'UTC' },
  gmt: { label: 'GMT (London)', tz: 'Europe/London' },
  london: { label: 'London', tz: 'Europe/London' },
  tokyo: { label: 'Tokyo', tz: 'Asia/Tokyo' },
  manila: { label: 'Manila', tz: 'Asia/Manila' },
  singapore: { label: 'Singapore', tz: 'Asia/Singapore' },
  seoul: { label: 'Seoul', tz: 'Asia/Seoul' },
  sydney: { label: 'Sydney', tz: 'Australia/Sydney' },
  paris: { label: 'Paris', tz: 'Europe/Paris' },
  berlin: { label: 'Berlin', tz: 'Europe/Berlin' },
  dubai: { label: 'Dubai', tz: 'Asia/Dubai' },
  'new york': { label: 'New York', tz: 'America/New_York' },
  nyc: { label: 'New York', tz: 'America/New_York' },
  la: { label: 'Los Angeles', tz: 'America/Los_Angeles' },
  'los angeles': { label: 'Los Angeles', tz: 'America/Los_Angeles' },
};

function tryWorldClock(query: string): InlineEvaluationResult | null {
  const q = query.trim().toLowerCase();
  const match = q.match(/^(?:time in\s+|clock\s+)?([a-z\s]+?)(?:\s+time)?$/);
  if (!match) return null;
  const cityKey = match[1].trim();
  const zone = WORLD_ZONES[cityKey];
  if (!zone) return null;

  const now = new Date();
  const timeStr = new Intl.DateTimeFormat('en-US', {
    timeZone: zone.tz,
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  }).format(now);
  const dateStr = new Intl.DateTimeFormat('en-US', {
    timeZone: zone.tz,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(now);

  return {
    kind: 'clock',
    label: `${zone.label} Time`,
    value: timeStr,
    detail: `${dateStr} • ${zone.tz}`,
  };
}

function tryUnitConversion(query: string): InlineEvaluationResult | null {
  const m = query
    .trim()
    .toLowerCase()
    .match(/^(-?\d+(?:\.\d+)?)\s*([a-z]+)\s+(?:to|in)\s+([a-z]+)$/);
  if (!m) return null;

  const num = Number(m[1]);
  const from = m[2];
  const to = m[3];
  if (!Number.isFinite(num)) return null;

  const fmt = (val: number, unit: string) => ({
    kind: 'unit' as const,
    label: `${num} ${from.toUpperCase()} → ${unit.toUpperCase()}`,
    value: `${Number(val.toFixed(4))} ${unit}`,
    detail: 'Instant unit conversion',
  });

  if (from === 'km' && (to === 'mi' || to === 'miles')) return fmt(num * 0.621371, 'mi');
  if ((from === 'mi' || from === 'miles') && to === 'km') return fmt(num / 0.621371, 'km');
  if (from === 'kg' && (to === 'lb' || to === 'lbs')) return fmt(num * 2.20462, 'lbs');
  if ((from === 'lb' || from === 'lbs') && to === 'kg') return fmt(num / 2.20462, 'kg');
  if (from === 'c' && to === 'f') return fmt((num * 9) / 5 + 32, '°F');
  if (from === 'f' && to === 'c') return fmt(((num - 32) * 5) / 9, '°C');
  if (from === 'cm' && (to === 'in' || to === 'inch')) return fmt(num / 2.54, 'in');
  if ((from === 'in' || from === 'inch') && to === 'cm') return fmt(num * 2.54, 'cm');
  if (from === 'gb' && to === 'mb') return fmt(num * 1024, 'MB');
  if (from === 'mb' && to === 'gb') return fmt(num / 1024, 'GB');

  return null;
}

function tryCurrencyConversion(
  query: string,
  rates: Record<string, number>,
  baseCurrency: string
): InlineEvaluationResult | null {
  const m = query
    .trim()
    .toLowerCase()
    .match(/^(-?\d+(?:\.\d+)?)\s*([a-z]{3})\s+(?:to|in)\s+([a-z]{3})$/);
  if (!m) return null;

  const amount = Number(m[1]);
  const from = m[2].toUpperCase();
  const to = m[3].toUpperCase();
  if (!Number.isFinite(amount)) return null;

  const base = baseCurrency.toUpperCase();
  const fromRate = from === base ? 1 : rates[from];
  const toRate = to === base ? 1 : rates[to];
  if (!fromRate || !toRate) return null;

  const converted = (amount / fromRate) * toRate;
  return {
    kind: 'currency',
    label: `${amount.toLocaleString()} ${from} → ${to}`,
    value: `${converted.toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })} ${to}`,
    detail: `Live FX rate (1 ${from} = ${(toRate / fromRate).toFixed(4)} ${to})`,
  };
}

// Safe recursive-descent arithmetic parser (no eval)
function safeEvalArithmetic(expr: string): number | null {
  let pos = 0;
  const src = expr.replace(/\s+/g, '');
  if (!/^[0-9+\-*/%^().]+$/.test(src)) return null;

  const peek = () => src[pos];
  const consume = () => src[pos++];

  function parseExpr(): number {
    let left = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parsePower();
    while (peek() === '*' || peek() === '/' || peek() === '%') {
      const op = consume();
      const right = parsePower();
      if (op === '*') left *= right;
      else if (op === '/') left = right === 0 ? NaN : left / right;
      else left %= right;
    }
    return left;
  }

  function parsePower(): number {
    const base = parseUnary();
    if (peek() === '^') {
      consume();
      return Math.pow(base, parsePower());
    }
    return base;
  }

  function parseUnary(): number {
    if (peek() === '-') {
      consume();
      return -parseUnary();
    }
    if (peek() === '+') {
      consume();
      return parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    if (peek() === '(') {
      consume();
      const val = parseExpr();
      if (peek() !== ')') return NaN;
      consume();
      return val;
    }
    const start = pos;
    while (pos < src.length && /[0-9.]/.test(src[pos])) pos++;
    if (start === pos) return NaN;
    return Number(src.slice(start, pos));
  }

  const result = parseExpr();
  if (pos !== src.length || !Number.isFinite(result)) return null;
  return result;
}

function tryMath(query: string): InlineEvaluationResult | null {
  const trimmed = query.trim();
  if (!trimmed) return null;

  // Support "18% of 2450"
  const pctMatch = trimmed.toLowerCase().match(/^(-?\d+(?:\.\d+)?)\s*%\s*of\s*(-?\d+(?:\.\d+)?)$/);
  if (pctMatch) {
    const pct = Number(pctMatch[1]);
    const whole = Number(pctMatch[2]);
    const res = (pct / 100) * whole;
    if (Number.isFinite(res)) {
      return {
        kind: 'math',
        label: `${pct}% of ${whole}`,
        value: Number(res.toFixed(6)).toLocaleString(),
        detail: 'Press Enter to copy result',
      };
    }
  }

  if (!/[+\-*/%^()]/.test(trimmed)) return null;
  const val = safeEvalArithmetic(trimmed);
  if (val === null) return null;

  return {
    kind: 'math',
    label: trimmed,
    value: Number(val.toFixed(6)).toLocaleString(),
    detail: 'Press Enter to copy result',
  };
}

export function evaluateCommandInline(
  query: string,
  fxRates: Record<string, number>,
  fxBase: string
): InlineEvaluationResult | null {
  const q = query.trim();
  if (!q) return null;
  return (
    tryMath(q) ??
    tryCurrencyConversion(q, fxRates, fxBase) ??
    tryUnitConversion(q) ??
    tryWorldClock(q)
  );
}
