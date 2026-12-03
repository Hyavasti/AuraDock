import type { ClockDesignId, DockThemeSettings, FontStyleId } from "../types/dock";

export const FONT_FAMILY_MAP: Record<FontStyleId, string> = {
  "modern-sans": '"Geist", "Inter", -apple-system, BlinkMacSystemFont, sans-serif',
  "geometric-display": '"Outfit", "Space Grotesk", sans-serif',
  "technical-mono": '"JetBrains Mono", "Geist Mono", monospace',
  "editorial-serif": '"Playfair Display", Georgia, serif',
  "rounded-soft": '"Plus Jakarta Sans", "Nunito", sans-serif',
};

export const CLOCK_DESIGNS: { id: ClockDesignId; label: string; description: string }[] = [
  { id: "minimal-digital", label: "Minimal Digital", description: "Clean time + date" },
  { id: "stacked-hero", label: "Stacked Hero", description: "Bold stacked hours" },
  { id: "analog-glass", label: "Analog Glass", description: "Sweeping dial face" },
  { id: "split-pill", label: "Split Pill", description: "Modular glass pills" },
  { id: "retro-matrix", label: "Retro Matrix", description: "LED dot-matrix" },
];

export const FONT_STYLES: { id: FontStyleId; label: string; sample: string; fontFamily: string }[] = [
  { id: "modern-sans", label: "Modern Sans", sample: "Geist / Clean", fontFamily: FONT_FAMILY_MAP["modern-sans"] },
  { id: "geometric-display", label: "Geometric", sample: "Outfit / Bold", fontFamily: FONT_FAMILY_MAP["geometric-display"] },
  { id: "technical-mono", label: "Technical Mono", sample: "JetBrains Mono", fontFamily: FONT_FAMILY_MAP["technical-mono"] },
  { id: "editorial-serif", label: "Editorial Serif", sample: "Playfair Serif", fontFamily: FONT_FAMILY_MAP["editorial-serif"] },
  { id: "rounded-soft", label: "Rounded Soft", sample: "Jakarta Sans", fontFamily: FONT_FAMILY_MAP["rounded-soft"] },
];

export const DEFAULT_THEME: DockThemeSettings = {
  containerHue: 250,
  containerChroma: 0.015,
  containerOpacity: 0.45,
  accentHue: 230,
  clockDesign: "minimal-digital",
  fontStyle: "modern-sans",
};

export function applyThemeTokens(theme?: DockThemeSettings): void {
  const t = { ...DEFAULT_THEME, ...theme };
  const h = Math.round(t.containerHue ?? 250);
  const c = Math.max(0, Math.min(0.08, t.containerChroma ?? 0.015));
  const op = Math.max(0.15, Math.min(0.92, t.containerOpacity ?? 0.45));
  const ah = Math.round(t.accentHue ?? 230);
  const fontId: FontStyleId = t.fontStyle && t.fontStyle in FONT_FAMILY_MAP ? t.fontStyle : "modern-sans";

  const root = document.documentElement.style;
  root.setProperty("--surface-dock", `oklch(0.18 ${c} ${h} / ${op.toFixed(2)})`);
  root.setProperty("--surface-pill", `oklch(0.22 ${c} ${h} / ${Math.min(0.88, op + 0.12).toFixed(2)})`);
  root.setProperty("--surface-pill-hover", `oklch(0.28 ${c} ${h} / ${Math.min(0.92, op + 0.22).toFixed(2)})`);
  root.setProperty("--surface-popover", `oklch(0.16 ${c} ${h} / ${Math.min(0.92, op + 0.28).toFixed(2)})`);
  root.setProperty("--accent-active", `oklch(0.78 0.12 ${ah})`);
  root.setProperty("--font-ui", FONT_FAMILY_MAP[fontId]);
}
