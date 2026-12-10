import { useState } from 'react';
import { Lightbulb, Lock, LockOpen, Power, Thermometer, Zap } from 'lucide-react';
import { calculateDeviceWatts, calculateTotalWatts } from '../core/actions';
import { ColorTemp, DeviceRoom, SmartDevice } from '../core/types';

interface SmartHomePanelProps {
  devices: SmartDevice[];
  onToggleDevice: (deviceId: string) => void;
  onChangeLevel: (deviceId: string, level: number) => void;
  onChangeColorTemp: (deviceId: string, colorTemp: ColorTemp) => void;
  onRunScene: (scene: 'workshop-focus' | 'lockdown' | 'evening-relax' | 'all-off') => void;
  expanded?: boolean;
}

const ROOMS: Array<'All' | DeviceRoom> = ['All', 'Workshop', 'Lab', 'Living Suite', 'Perimeter'];

export function SmartHomePanel({
  devices,
  onToggleDevice,
  onChangeLevel,
  onChangeColorTemp,
  onRunScene,
  expanded = false,
}: SmartHomePanelProps) {
  const [roomFilter, setRoomFilter] = useState<'All' | DeviceRoom>('All');

  const filteredDevices =
    roomFilter === 'All' ? devices : devices.filter((d) => d.room === roomFilter);
  const totalWatts = calculateTotalWatts(devices);
  const activeCount = devices.filter((d) => d.isOn).length;

  return (
    <section
      aria-label="Smart Home Control"
      className="flex h-full flex-col bg-[#0D1420] border border-slate-800/80 rounded-lg overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 px-4 py-3">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-100">
            Smart Home Grid
          </h2>
          <p className="font-mono text-xs tabular-nums text-slate-400">
            {activeCount}/{devices.length} Active · {totalWatts} W Draw
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onRunScene('workshop-focus')}
            className="h-8 rounded border border-slate-700/80 bg-[#070B12] px-2.5 text-xs font-medium text-slate-200 hover:border-cyan-500/60 hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0"
          >
            Workshop
          </button>
          <button
            type="button"
            onClick={() => onRunScene('lockdown')}
            className="h-8 rounded border border-slate-700/80 bg-[#070B12] px-2.5 text-xs font-medium text-amber-300 hover:border-amber-500/60 transition-colors whitespace-nowrap shrink-0"
          >
            Lockdown
          </button>
          <button
            type="button"
            onClick={() => onRunScene('all-off')}
            className="h-8 rounded border border-slate-700/80 bg-[#070B12] px-2.5 text-xs font-medium text-slate-300 hover:border-slate-500 transition-colors whitespace-nowrap shrink-0"
          >
            All Off
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1 border-b border-slate-800/80 bg-[#070B12]/60 px-3 py-2">
        {ROOMS.map((room) => (
          <button
            key={room}
            type="button"
            onClick={() => setRoomFilter(room)}
            className={`h-7 rounded px-2 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
              roomFilter === room
                ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/40'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            {room}
          </button>
        ))}
      </div>

      <div
        className={`flex-1 overflow-y-auto divide-y divide-slate-800/70 ${
          expanded ? 'grid grid-cols-1 md:grid-cols-2 divide-y-0 gap-px bg-slate-800/70' : ''
        }`}
      >
        {filteredDevices.length === 0 ? (
          <div className="p-6 text-center text-sm text-slate-400">
            No devices assigned to {roomFilter}.
          </div>
        ) : (
          filteredDevices.map((device) => {
            const watts = calculateDeviceWatts(device);
            const isSecurity = device.category === 'security';
            const isClimate = device.category === 'climate';
            const Icon = isSecurity
              ? device.locked
                ? Lock
                : LockOpen
              : isClimate
                ? Thermometer
                : device.category === 'power'
                  ? Zap
                  : Lightbulb;

            return (
              <div
                key={device.id}
                data-testid={`device-${device.id}`}
                className="flex flex-col gap-2.5 bg-[#0D1420] px-4 py-3"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          isSecurity
                            ? device.locked
                              ? 'text-emerald-400'
                              : 'text-amber-400'
                            : device.isOn
                              ? 'text-cyan-400'
                              : 'text-slate-500'
                        }`}
                      />
                      <span className="truncate text-sm font-medium text-slate-100">
                        {device.name}
                      </span>
                    </div>
                    <p className="mt-0.5 font-mono text-xs tabular-nums text-slate-400">
                      {device.room} ·{' '}
                      {isSecurity
                        ? device.locked
                          ? 'Locked'
                          : 'Unlocked'
                        : device.isOn
                          ? `${device.level ?? 100}${device.unit ?? '%'}`
                          : 'Standby'}{' '}
                      · {watts} W
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onToggleDevice(device.id)}
                    aria-label={
                      isSecurity
                        ? `Toggle lock for ${device.name}`
                        : `Toggle power for ${device.name}`
                    }
                    className={`inline-flex h-9 items-center gap-1.5 rounded border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      isSecurity
                        ? device.locked
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                          : 'border-amber-500/50 bg-amber-500/10 text-amber-300'
                        : device.isOn
                          ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300'
                          : 'border-slate-700 bg-[#070B12] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Power className="h-3.5 w-3.5" />
                    <span>
                      {isSecurity
                        ? device.locked
                          ? 'Locked'
                          : 'Unlocked'
                        : device.isOn
                          ? 'On'
                          : 'Off'}
                    </span>
                  </button>
                </div>

                {typeof device.level === 'number' && (
                  <div className="flex items-center gap-3">
                    <label htmlFor={`slider-${device.id}`} className="sr-only">
                      {device.name} level
                    </label>
                    <input
                      id={`slider-${device.id}`}
                      type="range"
                      min={isClimate ? 55 : 0}
                      max={isClimate ? 85 : 100}
                      value={device.level}
                      onChange={(e) => onChangeLevel(device.id, Number(e.target.value))}
                      className="h-1.5 flex-1 cursor-pointer accent-cyan-400"
                    />
                    <span className="w-12 text-right font-mono text-xs tabular-nums text-slate-300">
                      {device.level}
                      {device.unit}
                    </span>
                  </div>
                )}

                {device.category === 'lighting' && (
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-400">Spectrum</span>
                    <div className="flex items-center gap-1">
                      {(['warm', 'neutral', 'cool', 'daylight'] as ColorTemp[]).map((temp) => (
                        <button
                          key={temp}
                          type="button"
                          onClick={() => onChangeColorTemp(device.id, temp)}
                          className={`rounded px-2 py-0.5 capitalize transition-colors whitespace-nowrap shrink-0 ${
                            device.colorTemp === temp
                              ? 'bg-slate-700 text-slate-100'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {temp}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
