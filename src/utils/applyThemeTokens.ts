import type { DockThemeSettings } from "../types/dock";

export const DEFAULT_THEME: DockThemeSettings = {
  containerHue: 250,
  containerChroma: 0.015,
  containerOpacity: 0.45,
  accentHue: 230,
};

export function applyThemeTokens(theme?: DockThemeSettings): void {
  const t = theme ?? DEFAULT_THEME;
  const h = Math.round(t.containerHue ?? 250);
  const c = Math.max(0, Math.min(0.08, t.containerChroma ?? 0.015));
  const op = Math.max(0.15, Math.min(0.92, t.containerOpacity ?? 0.45));
  const ah = Math.round(t.accentHue ?? 230);

  const root = document.documentElement.style;
  root.setProperty("--surface-dock", `oklch(0.18 ${c} ${h} / ${op.toFixed(2)})`);
  root.setProperty("--surface-pill", `oklch(0.22 ${c} ${h} / ${Math.min(0.88, op + 0.12).toFixed(2)})`);
  root.setProperty("--surface-pill-hover", `oklch(0.28 ${c} ${h} / ${Math.min(0.92, op + 0.22).toFixed(2)})`);
  root.setProperty("--surface-popover", `oklch(0.16 ${c} ${h} / ${Math.min(0.92, op + 0.28).toFixed(2)})`);
  root.setProperty("--accent-active", `oklch(0.78 0.12 ${ah})`);
}
