import React, { useState } from 'react';
import {
  Cloud,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Droplets,
  MapPin,
  Pin,
  RefreshCw,
  Search,
  Sun,
  Wind,
} from 'lucide-react';
import { useTelemetryStore } from '../../store/useTelemetryStore';
import { useDesktopWidgetsStore } from '../../store/useDesktopWidgetsStore';
import type { WeatherCityOption } from '../../types/telemetry';
import { WidgetPopoverShell } from './WidgetPopoverShell';

interface WeatherWidgetProps {
  isVertical?: boolean;
}

function getWeatherIcon(kind: string) {
  switch (kind) {
    case 'sun':
      return Sun;
    case 'cloud-sun':
      return CloudSun;
    case 'rain':
      return CloudRain;
    case 'snow':
      return CloudSnow;
    case 'storm':
      return CloudLightning;
    default:
      return Cloud;
  }
}

export const WeatherWidget: React.FC<WeatherWidgetProps> = ({ isVertical = false }) => {
  const { weather, activePopover, setActivePopover, refreshWeather, searchWeatherCities } =
    useTelemetryStore();
  const pinWidgetToDesktop = useDesktopWidgetsStore((s) => s.pinWidgetToDesktop);
  const isOpen = activePopover === 'weather';
  const Icon = getWeatherIcon(weather.iconKind);

  const [cityQuery, setCityQuery] = useState('');
  const [cityResults, setCityResults] = useState<WeatherCityOption[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchedEmpty, setSearchedEmpty] = useState(false);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cityQuery.trim()) return;
    setSearching(true);
    setSearchedEmpty(false);
    try {
      const results = await searchWeatherCities(cityQuery);
      setCityResults(results);
      if (results.length > 0) {
        await refreshWeather(results[0]);
      } else {
        setSearchedEmpty(true);
      }
    } finally {
      setSearching(false);
    }
  };

  const handleSelectCity = async (city: WeatherCityOption) => {
    setCityResults([]);
    setCityQuery('');
    setSearchedEmpty(false);
    await refreshWeather(city);
  };

  return (
    <div className="relative flex items-center">
      <button
        type="button"
        title={`${weather.city}: ${weather.temperatureC}°C • ${weather.condition}`}
        onClick={() => void setActivePopover('weather')}
        className={`flex items-center justify-center rounded-full cursor-pointer hover:bg-white/10 transition-colors ${
          isVertical ? 'w-11 h-11 flex-col gap-0.5' : 'h-7 px-2 gap-1.5'
        }`}
      >
        <Icon className="w-3.5 h-3.5 text-amber-300 shrink-0" />
        <span className="text-[10.5px] font-medium font-mono tabular-nums text-white/90">
          {weather.temperatureC}°C
        </span>
      </button>

      <WidgetPopoverShell
        open={isOpen}
        title={weather.city || 'Weather'}
        subtitle={weather.isCached ? 'CACHED' : 'LIVE'}
        widthClass="w-72"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/8">
              <Icon className="h-6 w-6 text-amber-300" />
            </div>
            <div>
              <div className="text-xl font-semibold tabular-nums leading-none">
                {weather.temperatureC}°C
              </div>
              <div className="mt-1 text-[11px] text-white/70">{weather.condition}</div>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void pinWidgetToDesktop('weather', 'expanded')}
              title="Pin Weather to Desktop Wallpaper"
              className="cursor-pointer rounded-lg p-1.5 text-white/60 transition-colors hover:bg-white/10 hover:text-[var(--accent-active)]"
            >
              <Pin className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void refreshWeather()}
              title="Refresh weather"
              className="cursor-pointer rounded-lg p-1.5 text-white/60 transition-colors hover:bg-white/10 hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/8 pt-2.5 text-[11px]">
          <div className="flex items-center gap-1.5 rounded-lg bg-white/5 px-2.5 py-1.5">
            <Droplets className="h-3.5 w-3.5 text-sky-300" />
            <span className="text-white/70">Humidity</span>
            <span className="ml-auto font-mono tabular-nums">{weather.humidity}%</span>
          </div>
          <div className="flex items-center gap-1.5 rounded-lg bg-white/5 px-2.5 py-1.5">
            <Wind className="h-3.5 w-3.5 text-emerald-300" />
            <span className="text-white/70">Wind</span>
            <span className="ml-auto font-mono tabular-nums">{weather.windKmh} km/h</span>
          </div>
        </div>

        {/* City Search & Selection */}
        <form onSubmit={(e) => void handleSearch(e)} className="mt-3 border-t border-white/8 pt-2.5">
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1">
              <MapPin className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-white/45" />
              <input
                type="text"
                value={cityQuery}
                onChange={(e) => setCityQuery(e.target.value)}
                placeholder="Change city (e.g. Manila)..."
                style={{
                  background: 'oklch(0.20 0.012 250)',
                  borderColor: 'oklch(1 0 0 / 0.12)',
                }}
                className="w-full rounded-lg border py-1.5 pl-6 pr-2 text-[11px] text-white placeholder:text-white/40 focus:border-sky-400 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={searching || !cityQuery.trim()}
              title="Search city"
              className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-white/10 text-white/80 transition-colors hover:bg-white/20 disabled:opacity-40"
            >
              <Search className="h-3.5 w-3.5" />
            </button>
          </div>

          {searchedEmpty && !searching && (
            <div className="mt-1.5 px-1 text-[10.5px] text-amber-200/80">
              No matching city found. Try another spelling.
            </div>
          )}

          {cityResults.length > 0 && (
            <div className="mt-1.5 max-h-32 space-y-1 overflow-y-auto">
              {cityResults.map((c, idx) => (
                <button
                  key={`${c.name}-${c.latitude}-${idx}`}
                  type="button"
                  onClick={() => void handleSelectCity(c)}
                  className="flex w-full cursor-pointer items-center justify-between rounded-lg px-2 py-1.5 text-left text-[11px] text-white/85 transition-colors hover:bg-white/10"
                >
                  <span className="truncate font-medium">{c.name}</span>
                  <span className="ml-2 shrink-0 text-[10px] text-white/50">
                    {[c.admin1, c.country].filter(Boolean).join(', ')}
                  </span>
                </button>
              ))}
            </div>
          )}
        </form>
      </WidgetPopoverShell>
    </div>
  );
};
