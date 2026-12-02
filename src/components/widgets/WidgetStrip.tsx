import React, { useEffect, useState } from "react";
import { LayoutGrid } from "lucide-react";
import { useDockStore } from "../../store/useDockStore";
import { useTelemetryStore } from "../../store/useTelemetryStore";
import { useWidgetStore } from "../../store/useWidgetStore";
import type { WidgetCatalogId, WidgetPlacementTarget } from "../../types/widgets";
import { MediaWidget } from "./MediaWidget";
import { CurrencyWidget } from "./CurrencyWidget";
import { WeatherWidget } from "./WeatherWidget";
import { CalendarWidget } from "./CalendarWidget";
import { GmailWidget } from "./GmailWidget";
import { SocialPlatformWidget } from "./SocialPlatformWidget";
import { MarketsWidget } from "./MarketsWidget";
import { ScreenTimeWidget } from "./ScreenTimeWidget";
import { StorageWidget } from "./StorageWidget";
import { QuickTogglesWidget } from "./QuickTogglesWidget";
import { SysTrayWidget } from "./SysTrayWidget";
import { VolumeWidget } from "./VolumeWidget";
import { NotificationsWidget } from "./NotificationsWidget";
import { StartMenuWidget } from "./StartMenuWidget";
import { WidgetPopoverShell } from "./WidgetPopoverShell";

interface WidgetStripProps {
  isVertical?: boolean;
  targetFilter?: WidgetPlacementTarget;
  minimal?: boolean;
  maxInline?: number;
}

export const WidgetStrip: React.FC<WidgetStripProps> = ({
  isVertical = false,
  targetFilter,
  minimal = false,
  maxInline = 3,
}) => {
  const isEditing = useDockStore((s) => s.isEditing);
  const { widgets, hydrateWidgets, reorderActiveWidgets } = useWidgetStore();
  const {
    activePopover,
    setActivePopover,
    refreshFastTelemetry,
    refreshSlowTelemetry,
    refreshFxRates,
    refreshCalendar,
    refreshSocial,
    refreshMarkets,
    refreshGmail,
  } = useTelemetryStore();

  const [dragId, setDragId] = useState<WidgetCatalogId | null>(null);
  const [overId, setOverId] = useState<WidgetCatalogId | null>(null);

  useEffect(() => {
    void hydrateWidgets();
    void refreshFastTelemetry();
    void refreshSlowTelemetry();
    void refreshFxRates();
    void refreshCalendar();
    void refreshSocial();
    void refreshMarkets();
    void refreshGmail();

    const fastTimer = setInterval(() => void refreshFastTelemetry(), 2000);
    const slowTimer = setInterval(() => {
      void refreshSlowTelemetry();
      void refreshCalendar();
      void refreshGmail();
    }, 30000);
    const fxTimer = setInterval(() => {
      void refreshFxRates();
      void refreshSocial();
      void refreshMarkets();
    }, 900000);

    return () => {
      clearInterval(fastTimer);
      clearInterval(slowTimer);
      clearInterval(fxTimer);
    };
  }, [
    hydrateWidgets,
    refreshFastTelemetry,
    refreshSlowTelemetry,
    refreshFxRates,
    refreshCalendar,
    refreshSocial,
    refreshMarkets,
    refreshGmail,
  ]);

  const visibleWidgets = widgets
    .filter((w) => w.enabled && (!targetFilter || w.target === targetFilter))
    .sort((a, b) => a.order - b.order);

  const shouldOverflow = minimal && visibleWidgets.length > maxInline;
  const inlineWidgets = shouldOverflow ? visibleWidgets.slice(0, maxInline) : visibleWidgets;
  const overflowWidgets = shouldOverflow ? visibleWidgets.slice(maxInline) : [];
  const overflowIds = new Set(overflowWidgets.map((w) => w.id));
  const overflowOpen =
    activePopover === "services_overflow" ||
    (activePopover !== null && overflowIds.has(activePopover as WidgetCatalogId));

  const handleWidgetPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    startId: WidgetCatalogId
  ) => {
    if (!isEditing || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    setDragId(startId);
    setOverId(startId);
    let currentTarget: WidgetCatalogId = startId;

    const onPointerMove = (moveEvt: PointerEvent) => {
      const el = document.elementFromPoint(moveEvt.clientX, moveEvt.clientY);
      const slot = el?.closest("[data-widget-id]") as HTMLElement | null;
      const candidate = slot?.dataset.widgetId as WidgetCatalogId | undefined;
      if (candidate && candidate !== currentTarget) {
        currentTarget = candidate;
        setOverId(candidate);
      }
    };

    const onPointerUp = () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      if (currentTarget !== startId) {
        void reorderActiveWidgets(startId, currentTarget);
      }
      setDragId(null);
      setOverId(null);
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
  };

  const renderWidget = (id: WidgetCatalogId) => {
    switch (id) {
      case "weather":
        return <WeatherWidget isVertical={isVertical} />;
      case "media":
        return <MediaWidget isVertical={isVertical} />;
      case "currency":
        return <CurrencyWidget isVertical={isVertical} />;
      case "screentime":
        return <ScreenTimeWidget isVertical={isVertical} />;
      case "storage":
        return <StorageWidget isVertical={isVertical} />;
      case "toggles":
        return <QuickTogglesWidget isVertical={isVertical} minimalIsland={minimal} />;
      case "systray":
        return <SysTrayWidget isVertical={isVertical} />;
      case "volume":
        return <VolumeWidget />;
      case "notifications":
        return <NotificationsWidget />;
      case "start":
        return <StartMenuWidget />;
      case "calendar":
        return <CalendarWidget isVertical={isVertical} />;
      case "gmail":
        return <GmailWidget isVertical={isVertical} />;
      case "tiktok":
      case "facebook":
      case "instagram":
      case "youtube":
      case "twitch":
        return <SocialPlatformWidget platform={id} isVertical={isVertical} />;
      case "markets":
        return <MarketsWidget isVertical={isVertical} />;
    }
  };

  return (
    <div
      data-widget-strip="true"
      className={
        minimal
          ? "relative flex flex-row items-center gap-1"
          : isVertical
            ? "mt-0.5 flex flex-col items-center gap-1.5 border-t border-[var(--divider-hairline)] pt-2"
            : "ml-1 flex flex-row items-center gap-1.5 border-l border-[var(--divider-hairline)] pl-2"
      }
    >
      {inlineWidgets.map((w) => (
        <div
          key={w.id}
          data-widget-id={w.id}
          onPointerDown={(e) => handleWidgetPointerDown(e, w.id)}
          className={`rounded-xl transition-transform ${
            isEditing
              ? "cursor-grab ring-1 ring-white/25 active:cursor-grabbing [&_*]:pointer-events-none"
              : ""
          } ${dragId === w.id ? "scale-95 opacity-50" : ""} ${
            overId === w.id && dragId !== null && dragId !== w.id
              ? "ring-2 ring-[var(--accent-active)]"
              : ""
          }`}
        >
          {renderWidget(w.id)}
        </div>
      ))}

      {overflowWidgets.length > 0 && (
        <div className="relative flex items-center">
          <button
            type="button"
            title={`${overflowWidgets.length} more widgets`}
            onClick={() =>
              void setActivePopover(overflowOpen ? null : "services_overflow")
            }
            className={`flex h-7 cursor-pointer items-center gap-1 rounded-full px-2 font-mono text-[10px] font-semibold tabular-nums transition-colors ${
              overflowOpen
                ? "bg-white/20 text-white"
                : "bg-white/8 text-[var(--text-secondary)] hover:bg-white/15 hover:text-white"
            }`}
          >
            <LayoutGrid className="h-3 w-3" />
            <span>+{overflowWidgets.length}</span>
          </button>

          <WidgetPopoverShell
            open={overflowOpen}
            title="More Services"
            subtitle={`${overflowWidgets.length} ACTIVE`}
            widthClass="w-80"
            allowOverflow
          >
            <div className="flex flex-wrap items-center gap-2">
              {overflowWidgets.map((w) => (
                <div
                  key={w.id}
                  style={{
                    background: "var(--surface-pill)",
                    border: "1px solid var(--border-hairline)",
                  }}
                  className="rounded-full px-1 py-0.5"
                >
                  {renderWidget(w.id)}
                </div>
              ))}
            </div>
          </WidgetPopoverShell>
        </div>
      )}
    </div>
  );
};
