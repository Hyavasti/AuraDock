import React, { useEffect, useState } from "react";
import { useDockStore } from "../../store/useDockStore";
import { useTelemetryStore } from "../../store/useTelemetryStore";
import type { WidgetId } from "../../types/telemetry";
import { MediaWidget } from "./MediaWidget";
import { CurrencyWidget } from "./CurrencyWidget";
import { ScreenTimeWidget } from "./ScreenTimeWidget";
import { StorageWidget } from "./StorageWidget";
import { QuickTogglesWidget } from "./QuickTogglesWidget";
import { SysTrayWidget } from "./SysTrayWidget";

interface WidgetStripProps {
  isVertical?: boolean;
}

export const WidgetStrip: React.FC<WidgetStripProps> = ({ isVertical = false }) => {
  const isEditing = useDockStore((s) => s.isEditing);
  const {
    widgetOrder,
    reorderWidgets,
    refreshFastTelemetry,
    refreshSlowTelemetry,
    refreshFxRates,
  } = useTelemetryStore();

  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);

  useEffect(() => {
    void refreshFastTelemetry();
    void refreshSlowTelemetry();
    void refreshFxRates();

    const fastTimer = setInterval(() => void refreshFastTelemetry(), 2000);
    const slowTimer = setInterval(() => void refreshSlowTelemetry(), 30000);
    const fxTimer = setInterval(() => void refreshFxRates(), 900000);

    return () => {
      clearInterval(fastTimer);
      clearInterval(slowTimer);
      clearInterval(fxTimer);
    };
  }, [refreshFastTelemetry, refreshSlowTelemetry, refreshFxRates]);

  const handleWidgetPointerDown = (e: React.PointerEvent<HTMLDivElement>, startIdx: number) => {
    if (!isEditing || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    setDragIdx(startIdx);
    setOverIdx(startIdx);
    let currentTarget = startIdx;

    const onPointerMove = (moveEvt: PointerEvent) => {
      const el = document.elementFromPoint(moveEvt.clientX, moveEvt.clientY);
      const slot = el?.closest("[data-widget-slot]") as HTMLElement | null;
      if (slot) {
        const idx = Number(slot.dataset.widgetSlot);
        if (!Number.isNaN(idx) && idx !== currentTarget) {
          currentTarget = idx;
          setOverIdx(idx);
        }
      }
    };

    const onPointerUp = () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      if (currentTarget !== startIdx) {
        reorderWidgets(startIdx, currentTarget);
      }
      setDragIdx(null);
      setOverIdx(null);
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
  };

  const renderWidget = (id: WidgetId) => {
    switch (id) {
      case "media":
        return <MediaWidget isVertical={isVertical} />;
      case "currency":
        return <CurrencyWidget isVertical={isVertical} />;
      case "screentime":
        return <ScreenTimeWidget isVertical={isVertical} />;
      case "storage":
        return <StorageWidget isVertical={isVertical} />;
      case "toggles":
        return <QuickTogglesWidget isVertical={isVertical} />;
      case "systray":
        return <SysTrayWidget isVertical={isVertical} />;
    }
  };

  return (
    <div
      data-widget-strip="true"
      className={
        isVertical
          ? "mt-0.5 flex flex-col items-center gap-1.5 border-t border-[var(--divider-hairline)] pt-2"
          : "ml-1 flex flex-row items-center gap-1.5 border-l border-[var(--divider-hairline)] pl-2"
      }
    >
      {widgetOrder.map((id, idx) => (
        <div
          key={id}
          data-widget-slot={idx}
          onPointerDown={(e) => handleWidgetPointerDown(e, idx)}
          className={`rounded-xl transition-transform ${
            isEditing
              ? "cursor-grab ring-1 ring-white/25 active:cursor-grabbing [&_*]:pointer-events-none"
              : ""
          } ${dragIdx === idx ? "scale-95 opacity-50" : ""} ${
            overIdx === idx && dragIdx !== null && dragIdx !== idx
              ? "ring-2 ring-[var(--accent-active)]"
              : ""
          }`}
        >
          {renderWidget(id)}
        </div>
      ))}
    </div>
  );
};