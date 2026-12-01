import React, { useState } from 'react';
import {
  Bluetooth,
  Check,
  Coffee,
  Eye,
  EyeOff,
  Headphones,
  Lock,
  Mic,
  MicOff,
  Moon,
  RefreshCw,
  Signal,
  SlidersHorizontal,
  Wifi,
  X,
} from 'lucide-react';
import { useTelemetryStore } from '../../store/useTelemetryStore';
import { WidgetPopoverShell } from './WidgetPopoverShell';

interface QuickTogglesWidgetProps {
  isVertical?: boolean;
  minimalIsland?: boolean;
}

export const QuickTogglesWidget: React.FC<QuickTogglesWidgetProps> = ({
  isVertical = false,
  minimalIsland = false,
}) => {
  const {
    hardware,
    wifiNetworks,
    bluetoothDevices,
    connectingTarget,
    wifiPasswordPromptSsid,
    wifiError,
    bluetoothError,
    activePopover,
    setActivePopover,
    setWifiPasswordPrompt,
    toggleHardware,
    refreshWifiList,
    refreshBluetoothList,
    connectWifiNetwork,
    toggleBluetoothDevice,
  } = useTelemetryStore();

  const [wifiPassword, setWifiPassword] = useState('');

  const pillBtnClass = (active: boolean) =>
    `w-6 h-6 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
      active ? 'bg-sky-400/20 text-sky-300' : 'text-white/65 hover:bg-white/10'
    }`;

  const allSwitches = [
    {
      key: 'wifi' as const,
      label: hardware.wifiSsid || 'Wi-Fi',
      active: hardware.wifiEnabled,
      icon: Wifi,
    },
    {
      key: 'bluetooth' as const,
      label: 'Bluetooth',
      active: hardware.bluetoothEnabled,
      icon: Bluetooth,
    },
    {
      key: 'mic' as const,
      label: hardware.micMuted ? 'Mic Muted' : 'Mic Live',
      active: hardware.micMuted,
      icon: hardware.micMuted ? MicOff : Mic,
    },
    {
      key: 'keepAwake' as const,
      label: 'Keep Awake',
      active: hardware.keepAwake,
      icon: Coffee,
    },
    {
      key: 'desktopIcons' as const,
      label: 'Desktop Icons',
      active: hardware.desktopIconsVisible,
      icon: hardware.desktopIconsVisible ? Eye : EyeOff,
    },
    {
      key: 'dnd' as const,
      label: 'Do Not Disturb',
      active: hardware.dndEnabled,
      icon: Moon,
    },
  ];

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wifiPasswordPromptSsid || !wifiPassword.trim()) return;
    const ssid = wifiPasswordPromptSsid;
    const pass = wifiPassword;
    setWifiPassword('');
    await connectWifiNetwork(ssid, pass);
  };

  return (
    <div className="relative flex items-center">
      <div
        style={
          minimalIsland
            ? undefined
            : {
                background: 'oklch(0.21 0.014 250 / 0.72)',
                borderColor: 'oklch(1 0 0 / 0.09)',
              }
        }
        className={`flex items-center gap-1 ${
          minimalIsland
            ? 'flex-row'
            : `rounded-xl border ${isVertical ? 'w-11 flex-col py-1.5' : 'h-9 flex-row px-1.5'}`
        }`}
      >
        <button
          type="button"
          title="Wi-Fi Networks"
          onClick={() => setActivePopover('wifi')}
          className={pillBtnClass(hardware.wifiEnabled)}
        >
          <Wifi className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          title="Bluetooth Devices"
          onClick={() => setActivePopover('bluetooth')}
          className={pillBtnClass(hardware.bluetoothEnabled)}
        >
          <Bluetooth className="w-3.5 h-3.5" />
        </button>

        {minimalIsland && (
          <button
            type="button"
            title={hardware.dndEnabled ? 'Do Not Disturb: On' : 'Do Not Disturb: Off'}
            onClick={() => void toggleHardware('dnd', !hardware.dndEnabled)}
            className={pillBtnClass(hardware.dndEnabled)}
          >
            <Moon className="w-3.5 h-3.5" />
          </button>
        )}

        <button
          type="button"
          title="Quick Controls"
          onClick={() => setActivePopover('toggles')}
          className="w-7 h-7 rounded-full flex items-center justify-center text-white/65 hover:bg-white/10 transition-colors cursor-pointer"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Wi-Fi Networks Picker Popover */}
      <WidgetPopoverShell
        open={activePopover === 'wifi'}
        title="Wi-Fi"
        subtitle={hardware.wifiEnabled ? 'ON' : 'OFF'}
        widthClass="w-72"
      >
        <div className="flex items-center justify-between pb-2.5 mb-2 border-b border-white/8">
          <span className="text-[11px] text-white/75">Wi-Fi Radio</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => refreshWifiList()}
              title="Scan networks"
              className="p-1 rounded-lg hover:bg-white/10 text-white/65 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => toggleHardware('wifi', !hardware.wifiEnabled)}
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium cursor-pointer transition-colors ${
                hardware.wifiEnabled
                  ? 'bg-sky-500/30 text-sky-200'
                  : 'bg-white/10 text-white/65'
              }`}
            >
              {hardware.wifiEnabled ? 'On' : 'Off'}
            </button>
          </div>
        </div>

        {wifiError && (
          <div className="mb-2 rounded-lg border border-red-400/30 bg-red-500/15 px-2.5 py-1.5 text-[10px] text-red-200">
            {wifiError}
          </div>
        )}

        {!hardware.wifiEnabled ? (
          <div className="text-[11px] text-white/55 py-3 text-center">
            Turn on Wi-Fi to view available networks.
          </div>
        ) : wifiPasswordPromptSsid ? (
          <form onSubmit={(e) => void handlePasswordSubmit(e)} className="space-y-2 py-1">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-white/90 truncate">
                {wifiPasswordPromptSsid}
              </span>
              <button
                type="button"
                onClick={() => {
                  setWifiPassword('');
                  setWifiPasswordPrompt(null);
                }}
                className="p-0.5 text-white/50 hover:text-white cursor-pointer"
                title="Cancel"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <input
              type="password"
              autoFocus
              placeholder="Enter Wi-Fi security key..."
              value={wifiPassword}
              onChange={(e) => setWifiPassword(e.target.value)}
              style={{
                background: 'oklch(0.20 0.012 250)',
                borderColor: 'oklch(1 0 0 / 0.14)',
              }}
              className="w-full rounded-lg border px-2.5 py-1.5 text-[11px] text-white focus:border-sky-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!wifiPassword.trim() || connectingTarget === wifiPasswordPromptSsid}
              className="w-full rounded-lg bg-sky-500/30 hover:bg-sky-500/40 text-sky-100 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-40"
            >
              {connectingTarget === wifiPasswordPromptSsid ? 'Connecting...' : 'Join Network'}
            </button>
          </form>
        ) : wifiNetworks.length === 0 ? (
          <div className="text-[11px] text-white/55 py-3 text-center">
            Scanning available networks...
          </div>
        ) : (
          <div className="max-h-48 overflow-y-auto space-y-1">
            {wifiNetworks.map((net) => {
              const isConnecting = connectingTarget === net.ssid;
              return (
                <button
                  key={net.ssid}
                  type="button"
                  disabled={isConnecting}
                  title={`Signal strength: ${net.signalQuality}%`}
                  onClick={() => {
                    setWifiPassword('');
                    void connectWifiNetwork(net.ssid);
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-left text-[11px] transition-colors cursor-pointer ${
                    net.connected
                      ? 'bg-sky-500/20 text-sky-100 border border-sky-400/30'
                      : 'hover:bg-white/8 text-white/85'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Wifi className="w-3.5 h-3.5 shrink-0 opacity-80" />
                    <span className="truncate font-medium">{net.ssid}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 ml-2">
                    {isConnecting ? (
                      <span className="text-[10px] text-sky-300">Connecting...</span>
                    ) : (
                      <>
                        {net.secured && <Lock className="w-3 h-3 opacity-50" />}
                        <span className="flex items-center gap-0.5 font-mono text-[10px] opacity-65 tabular-nums">
                          <Signal className="w-2.5 h-2.5" />
                          {net.signalQuality}%
                        </span>
                        {net.connected && <Check className="w-3.5 h-3.5 text-sky-300" />}
                      </>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </WidgetPopoverShell>

      {/* Bluetooth Devices Picker Popover */}
      <WidgetPopoverShell
        open={activePopover === 'bluetooth'}
        title="Bluetooth"
        subtitle={hardware.bluetoothEnabled ? 'ON' : 'OFF'}
        widthClass="w-72"
      >
        <div className="flex items-center justify-between pb-2.5 mb-2 border-b border-white/8">
          <span className="text-[11px] text-white/75">Bluetooth Radio</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => refreshBluetoothList()}
              title="Refresh devices"
              className="p-1 rounded-lg hover:bg-white/10 text-white/65 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => toggleHardware('bluetooth', !hardware.bluetoothEnabled)}
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium cursor-pointer transition-colors ${
                hardware.bluetoothEnabled
                  ? 'bg-sky-500/30 text-sky-200'
                  : 'bg-white/10 text-white/65'
              }`}
            >
              {hardware.bluetoothEnabled ? 'On' : 'Off'}
            </button>
          </div>
        </div>

        {bluetoothError && (
          <div className="mb-2 rounded-lg border border-red-400/30 bg-red-500/15 px-2.5 py-1.5 text-[10px] text-red-200">
            {bluetoothError}
          </div>
        )}

        {!hardware.bluetoothEnabled ? (
          <div className="text-[11px] text-white/55 py-3 text-center">
            Turn on Bluetooth to connect paired devices.
          </div>
        ) : bluetoothDevices.length === 0 ? (
          <div className="text-[11px] text-white/55 py-3 text-center">
            No paired Bluetooth devices found.
          </div>
        ) : (
          <div className="max-h-48 overflow-y-auto space-y-1">
            {bluetoothDevices.map((dev) => {
              const isConnecting = connectingTarget === dev.address;
              return (
                <button
                  key={dev.address}
                  type="button"
                  disabled={isConnecting}
                  onClick={() => toggleBluetoothDevice(dev.address, !dev.connected)}
                  className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-left text-[11px] transition-colors cursor-pointer ${
                    dev.connected
                      ? 'bg-sky-500/20 text-sky-100 border border-sky-400/30'
                      : 'hover:bg-white/8 text-white/85'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Headphones className="w-3.5 h-3.5 shrink-0 opacity-80" />
                    <div className="min-w-0">
                      <div className="truncate font-medium">{dev.name}</div>
                      <div className="text-[10px] opacity-55">{dev.category}</div>
                    </div>
                  </div>
                  <span className="text-[10px] font-medium shrink-0 ml-2 opacity-80">
                    {isConnecting
                      ? dev.connected
                        ? 'Disconnecting...'
                        : 'Connecting...'
                      : dev.connected
                        ? 'Connected'
                        : 'Connect'}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </WidgetPopoverShell>

      {/* General Hardware Toggles Popover */}
      <WidgetPopoverShell open={activePopover === 'toggles'} title="Quick Controls" widthClass="w-72">
        <div className="grid grid-cols-2 gap-2">
          {allSwitches.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => toggleHardware(item.key, !item.active)}
                style={{
                  background: item.active
                    ? 'oklch(0.32 0.05 245 / 0.55)'
                    : 'oklch(0.20 0.012 250 / 0.8)',
                  borderColor: item.active
                    ? 'oklch(0.65 0.12 245 / 0.45)'
                    : 'oklch(1 0 0 / 0.07)',
                }}
                className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl border text-left transition-colors hover:brightness-110 cursor-pointer"
              >
                <Icon className="w-4 h-4 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11px] font-medium truncate">{item.label}</div>
                  <div style={{ color: 'oklch(0.65 0.01 250)' }} className="text-[10px]">
                    {item.active ? 'On' : 'Off'}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </WidgetPopoverShell>
    </div>
  );
};