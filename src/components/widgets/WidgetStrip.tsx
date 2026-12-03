import React, { useEffect, useState } from "react";
import { GripVertical, LayoutGrid } from "lucide-react";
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

  const lockedSysTray =
    minimal && targetFilter === "services"
      ? visibleWidgets.find((w) => w.id === "systray") ?? null
      : null;
  const flowWidgets = lockedSysTray
    ? visibleWidgets.filter((w) => w.id !== "systray")
    : visibleWidgets;

  const shouldOverflow = minimal && flowWidgets.length > maxInline;
  const inlineWidgets = shouldOverflow ? flowWidgets.slice(0, maxInline) : flowWidgets;
  const overflowWidgets = shouldOverflow ? flowWidgets.slice(maxInline) : [];
  const overflowIds = new Set(overflowWidgets.map((w) => w.id));
  const overflowOpen =
    activePopover === "services_overflow" ||
    (activePopover !== null && overflowIds.has(activePopover as WidgetCatalogId));

  const handleWidgetPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    startId: WidgetCatalogId
  ) => {
    if (e.button !== 0) return;

    const startX = e.clientX;
    const startY = e.clientY;
    let dragStarted = false;
    let currentTarget: WidgetCatalogId | "overflow_end" = startId;

    const onPointerMove = (moveEvt: PointerEvent) => {
      if (!dragStarted) {
        if (Math.hypot(moveEvt.clientX - startX, moveEvt.clientY - startY) < 6) {
          return;
        }
        dragStarted = true;
        setDragId(startId);
        setOverId(startId);
      }

      const el = document.elementFromPoint(moveEvt.clientX, moveEvt.clientY);
      const slot = el?.closest("[data-widget-id]") as HTMLElement | null;
      const candidate = slot?.dataset.widgetId as WidgetCatalogId | undefined;
      if (candidate && candidate !== currentTarget) {
        currentTarget = candidate;
        setOverId(candidate);
        return;
      }
      const overflowBtn = el?.closest("[data-widget-overflow]");
      if (overflowBtn && overflowWidgets.length > 0) {
        currentTarget = overflowWidgets[overflowWidgets.length - 1].id;
        setOverId(null);
      }
    };

    const onPointerUp = () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);

      if (dragStarted) {
        const suppressClick = (clickEvt: MouseEvent) => {
          clickEvt.preventDefault();
          clickEvt.stopPropagation();
        };
        window.addEventListener("click", suppressClick, { capture: true, once: true });
        window.setTimeout(
          () => window.removeEventListener("click", suppressClick, { capture: true }),
          80
        );

        if (currentTarget !== startId && currentTarget !== "overflow_end") {
          void reorderActiveWidgets(startId, currentTarget);
        }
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
      data-no-island-drag="true"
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
          title="Drag to reorder or move into More Services"
          className={`group relative flex cursor-grab items-center rounded-xl transition-all hover:bg-white/8 hover:ring-1 hover:ring-white/20 active:cursor-grabbing ${
            dragId === w.id ? "scale-95 opacity-50 cursor-grabbing" : ""
          } ${
            overId === w.id && dragId !== null && dragId !== w.id
              ? "ring-2 ring-[var(--accent-active)]"
              : ""
          }`}
        >
          {minimal && (
            <GripVertical className="-mr-0.5 ml-0.5 h-2.5 w-2.5 shrink-0 text-white/40 opacity-0 transition-opacity group-hover:opacity-80" />
          )}
          {renderWidget(w.id)}
        </div>
      ))}

      {overflowWidgets.length > 0 && (
        <div className="relative flex items-center" data-widget-overflow="true">
          <button
            type="button"
            title={`${overflowWidgets.length} more widgets (drop here to move)`}
            onClick={() =>
              void setActivePopover(overflowOpen ? null : "services_overflow")
            }
            className={`flex h-7 cursor-pointer items-center gap-1 rounded-full px-2 font-mono text-[10px] font-semibold tabular-nums transition-all ${
              dragId !== null
                ? "bg-[var(--accent-active)]/20 text-white ring-1 ring-[var(--accent-active)]/75"
                : overflowOpen
                  ? "bg-white/20 text-white"
                  : "bg-white/8 text-[var(--text-secondary)] hover:bg-white/15 hover:text-white hover:ring-1 hover:ring-white/20"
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
                  data-widget-id={w.id}
                  onPointerDown={(e) => handleWidgetPointerDown(e, w.id)}
                  style={{
                    background: "var(--surface-pill)",
                    border: "1px solid var(--border-hairline)",
                  }}
                  className={`flex cursor-grab items-center gap-0.5 rounded-full px-1.5 py-0.5 transition-all hover:bg-white/10 hover:ring-1 hover:ring-white/20 active:cursor-grabbing ${
                    dragId === w.id ? "scale-95 opacity-50" : ""
                  } ${
                    overId === w.id && dragId !== null && dragId !== w.id
                      ? "ring-2 ring-[var(--accent-active)]"
                      : ""
                  }`}
                >
                  <GripVertical className="h-2.5 w-2.5 shrink-0 text-white/35" />
                  {renderWidget(w.id)}
                </div>
              ))}
            </div>
          </WidgetPopoverShell>
        </div>
      )}

      {lockedSysTray && (
        <div className="ml-0.5 flex items-center border-l border-white/10 pl-1">
          <SysTrayWidget isVertical={isVertical} />
        </div>
      )}
    </div>
  );
};
