import { INITIAL_DEVICES, INITIAL_SCHEDULE } from './seedData';
import { JarvisVoiceName, MemoryEntry, ScheduleEvent, SmartDevice } from './types';

const STORAGE_KEY = 'jarvis_console_state_v1';

export interface PersistedConsoleState {
  devices: SmartDevice[];
  schedule: ScheduleEvent[];
  memories: MemoryEntry[];
  offlinePrivacy: boolean;
  voiceName: JarvisVoiceName;
  muted: boolean;
}

export function loadPersistedState(): PersistedConsoleState {
  const defaults: PersistedConsoleState = {
    devices: INITIAL_DEVICES,
    schedule: INITIAL_SCHEDULE,
    memories: [],
    offlinePrivacy: false,
    voiceName: 'Charon',
    muted: false,
  };

  if (typeof localStorage === 'undefined') return defaults;

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PersistedConsoleState>;
    return {
      devices: Array.isArray(parsed.devices) && parsed.devices.length > 0 ? parsed.devices : defaults.devices,
      schedule: Array.isArray(parsed.schedule) ? parsed.schedule : defaults.schedule,
      memories: Array.isArray(parsed.memories) ? parsed.memories : defaults.memories,
      offlinePrivacy: typeof parsed.offlinePrivacy === 'boolean' ? parsed.offlinePrivacy : defaults.offlinePrivacy,
      voiceName: parsed.voiceName ?? defaults.voiceName,
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : defaults.muted,
    };
  } catch {
    return defaults;
  }
}

export function savePersistedState(state: PersistedConsoleState): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}
