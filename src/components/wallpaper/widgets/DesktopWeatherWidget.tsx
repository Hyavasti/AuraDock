import React from "react";
import { Cloud, CloudLightning, CloudRain, Droplets, RefreshCw, Sun, Wind } from "lucide-react";
import { useTelemetryStore } from "../../../store/useTelemetryStore";
import type { DesktopWeatherStyle, DesktopWidgetConfig } from "../../../types/desktopWidgets";

interface DesktopWeatherWidgetProps {
  config: DesktopWidgetConfig;
}

function getWeatherIcon(kind: string) {
  switch (kind) {
    case "rain":
      return CloudRain;
    case "storm":
      return CloudLightning;
    case "cloud":
      return Cloud;
    default:
      return Sun;
  }
}

export const DesktopWeatherWidget: React.FC<DesktopWeatherWidgetProps> = ({ config }) => {
  const weather = useTelemetryStore((s) => s.weather);
  const refreshWeather = useTelemetryStore((s) => s.refreshWeather);
  const Icon = getWeatherIcon(weather.iconKind);

  const style: DesktopWeatherStyle =
    config.sizeMode === "maximized"
      ? "maximized-forecast"
      : ((config.style as DesktopWeatherStyle) || "detailed-card");

  if (style === "compact-pill") {
    return (
      <div className="flex h-full items-center justify-between gap-3 px-1">
        <div className="flex items-center gap-2.5">
          <Icon className="h-7 w-7 text-amber-300" />
          <div>
            <div className="text-xl font-bold leading-none text-white">
              {weather.temperatureC}°C
            </div>
            <div className="mt-1 text-[11px] text-white/70">{weather.city}</div>
          </div>
        </div>
        <span className="text-[11px] font-medium text-white/75">{weather.condition}</span>
      </div>
    );
  }

  const detailsBlock = (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10">
            <Icon className="h-7 w-7 text-amber-300" />
          </div>
          <div>
            <div className="text-2xl font-bold leading-none text-white">
              {weather.temperatureC}°C
            </div>
            <div className="mt-1 text-xs text-white/75">
              {weather.city} • {weather.condition}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void refreshWeather()}
          title="Refresh weather"
          className="cursor-pointer rounded-lg p-1.5 text-white/60 hover:bg-white/10 hover:text-white"
        >
          <RefreshCw className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2 text-[11px]">
        <div className="flex items-center gap-1.5 rounded-xl bg-white/8 px-2.5 py-1.5">
          <Droplets className="h-3.5 w-3.5 text-sky-300" />
          <span className="text-white/70">Humidity</span>
          <span className="ml-auto font-semibold">{weather.humidity}%</span>
        </div>
        <div className="flex items-center gap-1.5 rounded-xl bg-white/8 px-2.5 py-1.5">
          <Wind className="h-3.5 w-3.5 text-emerald-300" />
          <span className="text-white/70">Wind</span>
          <span className="ml-auto font-semibold">{weather.windKmh} km/h</span>
        </div>
      </div>
    </div>
  );

  if (style === "detailed-card") {
    return detailsBlock;
  }

  // maximized-forecast
  const baseTemp = weather.temperatureC;
  const hourly = [
    { label: "Now", temp: baseTemp },
    { label: "+3h", temp: baseTemp + 1 },
    { label: "+6h", temp: baseTemp - 1 },
    { label: "+9h", temp: baseTemp - 2 },
    { label: "+12h", temp: baseTemp - 3 },
  ];
  const days = ["Today", "Tomorrow", "Day 3", "Day 4", "Day 5"].map((d, i) => ({
    day: d,
    high: baseTemp + 2 - (i % 2),
    low: baseTemp - 4 - (i % 3),
  }));

  return (
    <div className="space-y-4">
      {detailsBlock}
      <div className="border-t border-white/10 pt-3">
        <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-white/60">
          Hourly Outlook
        </div>
        <div className="grid grid-cols-5 gap-2">
          {hourly.map((h) => (
            <div
              key={h.label}
              className="flex flex-col items-center rounded-xl bg-white/8 py-2 text-[11px]"
            >
              <span className="text-white/60">{h.label}</span>
              <Icon className="my-1.5 h-4 w-4 text-amber-300" />
              <span className="font-semibold text-white">{h.temp}°</span>
            </div>
          ))}
        </div>
      </div>
      <div className="border-t border-white/10 pt-3">
        <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-white/60">
          5-Day Outlook
        </div>
        <div className="space-y-1.5">
          {days.map((d) => (
            <div
              key={d.day}
              className="flex items-center justify-between rounded-xl bg-white/6 px-3 py-1.5 text-[11.5px]"
            >
              <span className="font-medium text-white">{d.day}</span>
              <span className="text-white/70">
                H: {d.high}° / L: {d.low}°
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
