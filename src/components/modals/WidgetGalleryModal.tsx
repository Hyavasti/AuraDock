import React, { useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Bell,
  Calendar,
  Check,
  Clock,
  CloudSun,
  Coins,
  Disc3,
  HardDrive,
  Image,
  Layers,
  LayoutGrid,
  Palette,
  Plus,
  Power,
  Search,
  SlidersHorizontal,
  TrendingUp,
  Type,
  Volume2,
  X,
} from "lucide-react";
import {
  WIDGET_CATALOG,
  WIDGET_CATEGORIES,
  WidgetCatalogEntry,
  WidgetCatalogId,
  WidgetCategory,
  WidgetPreviewSample,
  WidgetSize,
} from "../../types/widgets";
import { useWidgetStore } from "../../store/useWidgetStore";
import { useTelemetryStore } from "../../store/useTelemetryStore";
import { ColorsSettingsTab } from "./ColorsSettingsTab";
import { FontsSettingsTab } from "./FontsSettingsTab";
import { ClocksSettingsTab } from "./ClocksSettingsTab";
import { WallpaperSettingsTab } from "./WallpaperSettingsTab";
import { DesktopWidgetsTab } from "./DesktopWidgetsTab";
import {
  FacebookIcon,
  GmailIcon,
  InstagramIcon,
  TikTokIcon,
  TwitchIcon,
  YouTubeIcon,
} from "../widgets/BrandIcons";

interface WidgetGalleryModalProps {
  open: boolean;
  onClose: () => void;
  standaloneWindow?: boolean;
}

const WIDGET_ICON_MAP: Record<
  WidgetCatalogId,
  React.ComponentType<{ className?: string }>
> = {
  weather: CloudSun,
  currency: Coins,
  screentime: Activity,
  storage: HardDrive,
  systray: LayoutGrid,
  media: Disc3,
  toggles: SlidersHorizontal,
  volume: Volume2,
  notifications: Bell,
  start: Power,
  calendar: Calendar,
  gmail: GmailIcon,
  tiktok: TikTokIcon,
  facebook: FacebookIcon,
  instagram: InstagramIcon,
  youtube: YouTubeIcon,
  twitch: TwitchIcon,
  markets: TrendingUp,
};

const TARGET_LABEL: Record<string, string> = {
  services: "Top-Left Services",
  controls: "Top-Right Controls",
  media: "Center Island",
  dock: "Bottom Dock",
};

export const WidgetGalleryModal: React.FC<WidgetGalleryModalProps> = ({
  open,
  onClose,
  standaloneWindow = false,
}) => {
  const widgets = useWidgetStore((s) => s.widgets);
  const toggleWidget = useWidgetStore((s) => s.toggleWidget);
  const moveWidget = useWidgetStore((s) => s.moveWidget);

  const weather = useTelemetryStore((s) => s.weather);
  const fx = useTelemetryStore((s) => s.fx);
  const screenTime = useTelemetryStore((s) => s.screenTime);
  const drives = useTelemetryStore((s) => s.drives);
  const media = useTelemetryStore((s) => s.media);
  const volume = useTelemetryStore((s) => s.volume);
  const notifications = useTelemetryStore((s) => s.notifications);

  const [selectedCategory, setSelectedCategory] = useState<
    "All" | "Colors" | "Fonts" | "Clocks" | "Wallpaper" | "DesktopWidgets" | WidgetCategory
  >("All");
  const [searchQuery, setSearchQuery] = useState("");

  const activeCount = useMemo(
    () => widgets.filter((w) => w.enabled).length,
    [widgets]
  );

  const filteredCatalog = useMemo(() => {
    if (
      selectedCategory === "Colors" ||
      selectedCategory === "Fonts" ||
      selectedCategory === "Clocks" ||
      selectedCategory === "Wallpaper" ||
      selectedCategory === "DesktopWidgets"
    ) {
      return [];
    }
    const q = searchQuery.trim().toLowerCase();
    return WIDGET_CATALOG.filter((item) => {
      const matchesCat =
        selectedCategory === "All" ||
        item.category === selectedCategory ||
        item.tags.includes(selectedCategory);
      if (!matchesCat) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [selectedCategory, searchQuery]);

  const getLivePreview = (
    entry: WidgetCatalogEntry,
    size: WidgetSize
  ): WidgetPreviewSample => {
    const fallback = entry.sampleValues[size] ?? entry.sampleValues[entry.defaultSize];
    switch (entry.id) {
      case "weather": {
        const temp = `${weather.temperatureC}°C`;
        if (size === "compact") return { headline: temp, subline: weather.condition };
        if (size === "standard") {
          return {
            headline: `${temp} • ${weather.city}`,
            subline: weather.condition,
            badge: weather.isCached ? "CACHED" : "LIVE",
          };
        }
        return {
          headline: `${temp} • ${weather.city}`,
          subline: `Humidity ${weather.humidity}% • Wind ${weather.windKmh} km/h`,
          badge: "LIVE",
        };
      }
      case "currency": {
        const php = fx.rates.PHP?.toFixed(2) ?? "58.45";
        if (size === "compact") return { headline: `₱${php}`, subline: fx.base };
        if (size === "standard") {
          return { headline: `1 ${fx.base} = ${php} PHP`, subline: fx.updatedAt, badge: "FX" };
        }
        const eur = fx.rates.EUR?.toFixed(2) ?? "0.92";
        return {
          headline: `1 ${fx.base} → ₱${php} • €${eur}`,
          subline: fx.updatedAt,
          badge: fx.isCached ? "CACHED" : "LIVE",
        };
      }
      case "screentime": {
        const mins = Math.round(screenTime.totalSeconds / 60);
        const hrs = Math.floor(mins / 60);
        const rem = mins % 60;
        const formatted = hrs > 0 ? `${hrs}h ${rem}m` : `${rem}m`;
        const topApp = screenTime.apps[0]?.displayName;
        if (size === "compact") return { headline: formatted, subline: "Today" };
        return {
          headline: `${formatted} active`,
          subline: topApp ? `Top: ${topApp}` : "Foreground tracker",
          badge: "TODAY",
        };
      }
      case "storage": {
        const primary = drives[0];
        if (!primary) return fallback;
        if (size === "compact") {
          return { headline: `${Math.round(primary.percentUsed)}%`, subline: primary.letter };
        }
        return {
          headline: `${primary.letter} ${primary.freeGb.toFixed(0)} GB free`,
          subline: `${Math.round(primary.percentUsed)}% used of ${primary.totalGb.toFixed(0)} GB`,
          badge: primary.isLow ? "LOW" : "OK",
        };
      }
      case "media": {
        if (!media.hasSession) return fallback;
        if (size === "compact") {
          return { headline: media.isPlaying ? "Playing" : "Paused", subline: "Media" };
        }
        return {
          headline: media.title || "Now Playing",
          subline: media.artist || "System Audio",
          badge: media.isPlaying ? "LIVE" : "PAUSED",
        };
      }
      case "volume": {
        const label = volume.muted ? "Muted" : `${volume.percent}%`;
        return {
          headline: size === "compact" ? label : `Master ${label}`,
          subline: "Default Output",
          badge: "AUDIO",
        };
      }
      case "notifications": {
        const count = notifications.items.length;
        return {
          headline: size === "compact" ? `${count}` : `${count} Unread`,
          subline: count > 0 ? notifications.items[0].title : "All caught up",
          badge: "INBOX",
        };
      }
      default:
        return fallback;
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
          onMouseDown={(e) => {
            if (!standaloneWindow && e.target === e.currentTarget) onClose();
          }}
          className={
            standaloneWindow
              ? "flex h-screen w-screen flex-col overflow-hidden"
              : "fixed inset-0 z-50 flex items-center justify-center p-4"
          }
        >
          <motion.div
            initial={standaloneWindow ? false : { opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={standaloneWindow ? undefined : { opacity: 0, scale: 0.97, y: 6 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            onMouseDown={(e) => e.stopPropagation()}
            style={{
              background: "oklch(0.14 0.015 250 / 0.45)",
              border: standaloneWindow
                ? "1px solid oklch(1 0 0 / 0.18)"
                : "1px solid var(--border-hairline-strong)",
              boxShadow: standaloneWindow
                ? "none"
                : "0 24px 64px oklch(0.04 0.01 250 / 0.58)",
            }}
            className={
              standaloneWindow
                ? "flex h-full w-full flex-col overflow-hidden backdrop-blur-2xl [text-shadow:0_1px_3px_oklch(0.03_0.01_250_/_0.95),0_0_8px_oklch(0.03_0.01_250_/_0.75)]"
                : "flex h-[500px] max-h-[88vh] w-[780px] max-w-[94vw] flex-col overflow-hidden rounded-[22px] backdrop-blur-2xl [text-shadow:0_1px_3px_oklch(0.03_0.01_250_/_0.95),0_0_8px_oklch(0.03_0.01_250_/_0.75)]"
            }
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-3 border-b border-[var(--divider-hairline)] px-4 py-3">
              <div className="flex items-center gap-2.5">
                <LayoutGrid className="h-4 w-4 text-[var(--accent-active)]" />
                <span className="text-[13px] font-semibold tracking-tight text-[var(--text-primary)]">
                  Widget Gallery
                </span>
                <span
                  style={{
                    background: "var(--surface-pill)",
                    border: "1px solid var(--border-hairline)",
                  }}
                  className="rounded-full px-2 py-0.5 text-[10px] font-medium tabular-nums text-[var(--text-secondary)]"
                >
                  {activeCount} active
                </span>
              </div>

              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search widgets..."
                    style={{
                      background: "var(--surface-pill)",
                      border: "1px solid var(--border-hairline)",
                    }}
                    className="h-7 w-44 rounded-full pl-8 pr-3 text-[11px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-active)] focus:outline-none"
                  />
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  title="Close Widget Gallery"
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-pill-hover)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Body: Category Sidebar + Preview Grid */}
            <div className="flex min-h-0 flex-1">
              {/* Category Sidebar */}
              <aside
                style={{ background: "oklch(0.14 0.015 250 / 0.36)" }}
                className="flex w-40 shrink-0 flex-col gap-1 overflow-y-auto border-r border-[var(--divider-hairline)] p-3"
              >
                {WIDGET_CATEGORIES.map((cat) => {
                  const active = selectedCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      style={
                        active
                          ? {
                              background: "oklch(0.24 0.02 250 / 0.72)",
                              borderColor: "oklch(1 0 0 / 0.2)",
                            }
                          : undefined
                      }
                      className={`flex cursor-pointer items-center justify-between rounded-[10px] border border-transparent px-2.5 py-1.5 text-left text-[11px] font-medium transition-colors ${
                        active
                          ? "text-white"
                          : "text-white/85 hover:bg-white/12 hover:text-white"
                      }`}
                    >
                      <span>{cat}</span>
                    </button>
                  );
                })}

                <div className="my-1 h-px w-full bg-white/12" />

                <button
                  type="button"
                  onClick={() => setSelectedCategory("Colors")}
                  style={
                    selectedCategory === "Colors"
                      ? {
                          background: "oklch(0.24 0.02 250 / 0.72)",
                          borderColor: "oklch(1 0 0 / 0.2)",
                        }
                      : undefined
                  }
                  className={`flex cursor-pointer items-center gap-2 rounded-[10px] border border-transparent px-2.5 py-1.5 text-left text-[11px] font-medium transition-colors ${
                    selectedCategory === "Colors"
                      ? "text-white"
                      : "text-white/85 hover:bg-white/12 hover:text-white"
                  }`}
                >
                  <Palette className="h-3.5 w-3.5 text-[var(--accent-active)]" />
                  <span>Colors & Glass</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedCategory("Fonts")}
                  style={
                    selectedCategory === "Fonts"
                      ? {
                          background: "oklch(0.24 0.02 250 / 0.72)",
                          borderColor: "oklch(1 0 0 / 0.2)",
                        }
                      : undefined
                  }
                  className={`flex cursor-pointer items-center gap-2 rounded-[10px] border border-transparent px-2.5 py-1.5 text-left text-[11px] font-medium transition-colors ${
                    selectedCategory === "Fonts"
                      ? "text-white"
                      : "text-white/85 hover:bg-white/12 hover:text-white"
                  }`}
                >
                  <Type className="h-3.5 w-3.5 text-violet-300" />
                  <span>Fonts</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedCategory("Clocks")}
                  style={
                    selectedCategory === "Clocks"
                      ? {
                          background: "oklch(0.24 0.02 250 / 0.72)",
                          borderColor: "oklch(1 0 0 / 0.2)",
                        }
                      : undefined
                  }
                  className={`flex cursor-pointer items-center gap-2 rounded-[10px] border border-transparent px-2.5 py-1.5 text-left text-[11px] font-medium transition-colors ${
                    selectedCategory === "Clocks"
                      ? "text-white"
                      : "text-white/85 hover:bg-white/12 hover:text-white"
                  }`}
                >
                  <Clock className="h-3.5 w-3.5 text-sky-300" />
                  <span>Clocks</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedCategory("Wallpaper")}
                  style={
                    selectedCategory === "Wallpaper"
                      ? {
                          background: "oklch(0.24 0.02 250 / 0.72)",
                          borderColor: "oklch(1 0 0 / 0.2)",
                        }
                      : undefined
                  }
                  className={`flex cursor-pointer items-center gap-2 rounded-[10px] border border-transparent px-2.5 py-1.5 text-left text-[11px] font-medium transition-colors ${
                    selectedCategory === "Wallpaper"
                      ? "text-white"
                      : "text-white/85 hover:bg-white/12 hover:text-white"
                  }`}
                >
                  <Image className="h-3.5 w-3.5 text-amber-300" />
                  <span>Wallpaper</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedCategory("DesktopWidgets")}
                  style={
                    selectedCategory === "DesktopWidgets"
                      ? {
                          background: "oklch(0.24 0.02 250 / 0.72)",
                          borderColor: "oklch(1 0 0 / 0.2)",
                        }
                      : undefined
                  }
                  className={`flex cursor-pointer items-center gap-2 rounded-[10px] border border-transparent px-2.5 py-1.5 text-left text-[11px] font-medium transition-colors ${
                    selectedCategory === "DesktopWidgets"
                      ? "text-white"
                      : "text-white/85 hover:bg-white/12 hover:text-white"
                  }`}
                >
                  <Layers className="h-3.5 w-3.5 text-emerald-300" />
                  <span>Desktop Widgets</span>
                </button>
              </aside>

              {/* Widget Cards or Customization Tabs */}
              <div className="flex-1 overflow-y-auto p-4">
                {selectedCategory === "Colors" ? (
                  <ColorsSettingsTab />
                ) : selectedCategory === "Fonts" ? (
                  <FontsSettingsTab />
                ) : selectedCategory === "Clocks" ? (
                  <ClocksSettingsTab />
                ) : selectedCategory === "Wallpaper" ? (
                  <WallpaperSettingsTab />
                ) : selectedCategory === "DesktopWidgets" ? (
                  <DesktopWidgetsTab />
                ) : filteredCatalog.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-xs text-[var(--text-muted)]">
                    No widgets match "{searchQuery}".
                  </div>
                ) : (
                  <div
                    className={`grid gap-3.5 ${
                      standaloneWindow ? "grid-cols-3" : "grid-cols-2"
                    }`}
                  >
                    {filteredCatalog.map((entry) => {
                      const config = widgets.find((w) => w.id === entry.id);
                      const isEnabled = config?.enabled ?? false;
                      const preview = getLivePreview(entry, "compact");
                      const Icon = WIDGET_ICON_MAP[entry.id];

                      return (
                        <div
                          key={entry.id}
                          style={{
                            border: isEnabled
                              ? "1px solid oklch(0.78 0.12 230 / 0.45)"
                              : "1px solid oklch(1 0 0 / 0.15)",
                          }}
                          className="flex flex-col justify-between rounded-[16px] bg-[oklch(0.16_0.015_250_/_0.54)] p-3 transition-all duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:scale-[1.02] hover:border-[oklch(0.78_0.12_230_/_0.75)] hover:bg-[oklch(0.22_0.02_250_/_0.82)] hover:shadow-[0_12px_28px_oklch(0.04_0.01_250_/_0.6)]"
                        >
                          {/* Card Header */}
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <div
                                  style={{
                                    background: `oklch(0.28 0.05 ${entry.accentHue} / 0.65)`,
                                    border: "1px solid var(--border-hairline)",
                                  }}
                                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[10px]"
                                >
                                  <Icon className="h-3.5 w-3.5 text-[var(--text-primary)]" />
                                </div>
                                <div className="min-w-0">
                                  <div className="truncate text-[12px] font-semibold text-[var(--text-primary)]">
                                    {entry.name}
                                  </div>
                                  <div className="truncate text-[10px] text-white/80">
                                    {TARGET_LABEL[config?.target ?? entry.defaultTarget]}
                                  </div>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => void toggleWidget(entry.id)}
                                style={
                                  isEnabled
                                    ? {
                                        background: "oklch(0.78 0.12 230 / 0.22)",
                                        color: "var(--accent-active)",
                                        border: "1px solid oklch(0.78 0.12 230 / 0.4)",
                                      }
                                    : {
                                        background: "var(--surface-pill-hover)",
                                        color: "var(--text-primary)",
                                        border: "1px solid var(--border-hairline)",
                                      }
                                }
                                className="flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-semibold transition-opacity hover:opacity-90"
                              >
                                {isEnabled ? (
                                  <>
                                    <Check className="h-3 w-3" />
                                    <span>Added</span>
                                  </>
                                ) : (
                                  <>
                                    <Plus className="h-3 w-3" />
                                    <span>Add</span>
                                  </>
                                )}
                              </button>
                            </div>

                            <p className="mt-2 line-clamp-2 text-[10.5px] leading-relaxed text-white/90">
                              {entry.description}
                            </p>
                          </div>

                          {/* Multi-Size Live/Sample Preview Strip */}
                          <div className="mt-2.5 border-t border-[var(--divider-hairline)] pt-2">
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="truncate text-[11px] font-semibold tabular-nums text-white">
                                  {preview.headline}
                                </div>
                                <div className="truncate text-[10px] text-white/80">
                                  {preview.subline}
                                </div>
                              </div>
                              {preview.badge && (
                                <span className="shrink-0 rounded-full border border-white/20 px-1.5 py-0.5 text-[9px] font-medium tabular-nums text-white/90">
                                  {preview.badge}
                                </span>
                              )}
                            </div>

                            {/* Position Reorder */}
                            {isEnabled && config?.target === "services" && (
                              <div className="mt-2 flex items-center justify-end gap-0.5">
                                <button
                                  type="button"
                                  title="Move earlier in island"
                                  onClick={() => void moveWidget(entry.id, -1)}
                                  className="cursor-pointer rounded p-0.5 text-[var(--text-secondary)] hover:bg-white/10 hover:text-[var(--text-primary)]"
                                >
                                  <ArrowLeft className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  title="Move later in island"
                                  onClick={() => void moveWidget(entry.id, 1)}
                                  className="cursor-pointer rounded p-0.5 text-[var(--text-secondary)] hover:bg-white/10 hover:text-[var(--text-primary)]"
                                >
                                  <ArrowRight className="h-3 w-3" />
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
