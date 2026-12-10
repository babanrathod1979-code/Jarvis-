import {
  ColorTemp,
  DeviceCategory,
  DeviceRoom,
  MemoryCategory,
  MemoryEntry,
  ScheduleCategory,
  ScheduleEvent,
  SmartDevice,
} from './types';

export interface ControlDeviceInput {
  target?: string;
  room?: DeviceRoom;
  category?: DeviceCategory;
  isOn?: boolean;
  level?: number;
  colorTemp?: ColorTemp;
  locked?: boolean;
  scene?: 'workshop-focus' | 'lockdown' | 'evening-relax' | 'all-off';
}

export interface ControlDeviceResult {
  devices: SmartDevice[];
  matchedCount: number;
  summary: string;
  actions: string[];
}

export function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function calculateDeviceWatts(device: SmartDevice): number {
  if (!device.isOn) return 0;
  if (device.category === 'lighting' || device.category === 'power') {
    const ratio = (device.level ?? 100) / 100;
    return Math.round(device.baseWatts * Math.max(0.1, ratio));
  }
  return device.baseWatts;
}

export function calculateTotalWatts(devices: SmartDevice[]): number {
  return devices.reduce((sum, d) => sum + calculateDeviceWatts(d), 0);
}

export function applyDeviceControl(
  devices: SmartDevice[],
  input: ControlDeviceInput
): ControlDeviceResult {
  if (input.scene) {
    const actions: string[] = [];
    const next = devices.map((dev) => {
      if (input.scene === 'lockdown') {
        if (dev.category === 'security') {
          actions.push(`${dev.name} -> Armed & Locked`);
          return { ...dev, isOn: true, locked: true };
        }
        if (dev.category === 'lighting') {
          return { ...dev, isOn: false };
        }
        return dev;
      }
      if (input.scene === 'workshop-focus') {
        if (dev.room === 'Workshop' || dev.room === 'Lab') {
          const nextLevel = dev.category === 'lighting' ? 85 : dev.level;
          actions.push(`${dev.name} -> Active`);
          return { ...dev, isOn: true, level: nextLevel };
        }
        if (dev.room === 'Living Suite' && dev.category === 'lighting') {
          return { ...dev, isOn: false };
        }
        return dev;
      }
      if (input.scene === 'evening-relax') {
        if (dev.room === 'Living Suite' && dev.category === 'lighting') {
          actions.push(`${dev.name} -> 35% Warm`);
          return { ...dev, isOn: true, level: 35, colorTemp: 'warm' as ColorTemp };
        }
        if (dev.room === 'Workshop' && dev.category !== 'climate') {
          return { ...dev, isOn: false };
        }
        if (dev.category === 'security') {
          return { ...dev, isOn: true, locked: true };
        }
        return dev;
      }
      if (input.scene === 'all-off') {
        if (dev.category === 'lighting' || dev.category === 'power') {
          actions.push(`${dev.name} -> Off`);
          return { ...dev, isOn: false };
        }
        return dev;
      }
      return dev;
    });

    const sceneNames: Record<NonNullable<ControlDeviceInput['scene']>, string> = {
      lockdown: 'Perimeter Lockdown engaged: all locks secured, sensors armed, non-essential lighting extinguished.',
      'workshop-focus': 'Workshop Focus protocol active: fabrication and lab arrays energized.',
      'evening-relax': 'Evening relaxation profile active: living suite dimmed to warm ambience and perimeter secured.',
      'all-off': 'All lighting and fabrication power circuits powered down.',
    };

    return {
      devices: next,
      matchedCount: actions.length || devices.length,
      summary: sceneNames[input.scene],
      actions,
    };
  }

  const targetQuery = input.target?.trim().toLowerCase() ?? '';
  const actions: string[] = [];
  let matchedCount = 0;

  const next = devices.map((dev) => {
    let matches = false;
    if (input.room && dev.room.toLowerCase() === input.room.toLowerCase()) {
      matches = true;
    }
    if (input.category && dev.category === input.category) {
      if (!input.room || dev.room.toLowerCase() === input.room.toLowerCase()) {
        matches = true;
      }
    }
    if (targetQuery) {
      const nameMatch = dev.name.toLowerCase().includes(targetQuery);
      const idMatch = dev.id.toLowerCase() === targetQuery;
      const roomMatch = dev.room.toLowerCase().includes(targetQuery);
      const keywordMatch =
        (targetQuery.includes('light') && dev.category === 'lighting') ||
        (targetQuery.includes('thermostat') && dev.category === 'climate') ||
        (targetQuery.includes('temp') && dev.category === 'climate') ||
        (targetQuery.includes('lock') && dev.id === 'dev-front-lock') ||
        (targetQuery.includes('door') && dev.id === 'dev-front-lock') ||
        (targetQuery.includes('sensor') && dev.id === 'dev-perimeter-cam') ||
        (targetQuery.includes('camera') && dev.id === 'dev-perimeter-cam') ||
        (targetQuery.includes('bench') && dev.id === 'dev-bench-power');
      matches = nameMatch || idMatch || (roomMatch && (!input.category || dev.category === input.category)) || keywordMatch;
      // Narrow if both room and category keyword appeared in targetQuery
      if (targetQuery.includes('workshop') && dev.room !== 'Workshop') matches = false;
      if (targetQuery.includes('lab') && dev.room !== 'Lab') matches = false;
      if ((targetQuery.includes('living') || targetQuery.includes('suite')) && dev.room !== 'Living Suite') matches = false;
      if (targetQuery.includes('perimeter') && dev.room !== 'Perimeter') matches = false;
    }

    if (!matches) return dev;
    matchedCount += 1;

    const updated = { ...dev };
    if (typeof input.isOn === 'boolean') {
      updated.isOn = input.isOn;
    }
    if (typeof input.level === 'number') {
      if (updated.category === 'climate') {
        updated.level = clampNumber(input.level, 55, 85);
        updated.isOn = true;
      } else {
        updated.level = clampNumber(input.level, 0, 100);
        updated.isOn = updated.level > 0;
      }
    }
    if (input.colorTemp && updated.category === 'lighting') {
      updated.colorTemp = input.colorTemp;
      updated.isOn = true;
    }
    if (typeof input.locked === 'boolean' && updated.category === 'security') {
      updated.locked = input.locked;
      updated.isOn = true;
    }

    const stateLabel =
      updated.category === 'security'
        ? updated.locked
          ? 'Locked / Armed'
          : 'Unlocked'
        : updated.category === 'climate'
          ? `${updated.level ?? 70}°F`
          : updated.isOn
            ? `${updated.level ?? 100}%`
            : 'Off';

    actions.push(`${updated.name} -> ${stateLabel}`);
    return updated;
  });

  if (matchedCount === 0) {
    return {
      devices,
      matchedCount: 0,
      summary: 'No matching smart home device was found for that specification.',
      actions: [],
    };
  }

  return {
    devices: next,
    matchedCount,
    summary: `Adjusted ${matchedCount} ${matchedCount === 1 ? 'system' : 'systems'}: ${actions.join(', ')}.`,
    actions,
  };
}

export function sortScheduleEvents(events: ScheduleEvent[]): ScheduleEvent[] {
  return [...events].sort((a, b) => a.time.localeCompare(b.time));
}

export function normalizeTimeString(raw: string): string | null {
  const trimmed = raw.trim().toLowerCase();
  const match24 = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  if (match24) {
    const h = parseInt(match24[1], 10);
    const m = parseInt(match24[2], 10);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
  }
  const match12 = trimmed.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/);
  if (match12) {
    let h = parseInt(match12[1], 10);
    const m = parseInt(match12[2] ?? '0', 10);
    const meridiem = match12[3];
    if (h < 1 || h > 12 || m < 0 || m > 59) return null;
    if (meridiem === 'pm' && h !== 12) h += 12;
    if (meridiem === 'am' && h === 12) h = 0;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  return null;
}

export interface AddScheduleInput {
  title: string;
  time: string;
  durationMinutes?: number;
  location?: string;
  category?: ScheduleCategory;
}

export function addScheduleEvent(
  events: ScheduleEvent[],
  input: AddScheduleInput
): { schedule: ScheduleEvent[]; event?: ScheduleEvent; error?: string } {
  const title = input.title.trim();
  if (!title) {
    return { schedule: events, error: 'Event title is required.' };
  }
  const normalizedTime = normalizeTimeString(input.time);
  if (!normalizedTime) {
    return { schedule: events, error: 'Valid time (e.g. 14:30 or 2:30 PM) is required.' };
  }
  const durationMinutes = clampNumber(input.durationMinutes ?? 30, 5, 480);
  const newEvent: ScheduleEvent = {
    id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title,
    time: normalizedTime,
    durationMinutes,
    location: input.location?.trim() || 'Workshop',
    category: input.category ?? 'briefing',
    completed: false,
  };

  return {
    schedule: sortScheduleEvents([...events, newEvent]),
    event: newEvent,
  };
}

export function toggleScheduleEvent(events: ScheduleEvent[], idOrTitle: string): {
  schedule: ScheduleEvent[];
  matched?: ScheduleEvent;
} {
  const q = idOrTitle.trim().toLowerCase();
  let matched: ScheduleEvent | undefined;
  const next = events.map((evt) => {
    if (evt.id === idOrTitle || evt.title.toLowerCase().includes(q)) {
      matched = { ...evt, completed: !evt.completed };
      return matched;
    }
    return evt;
  });
  return { schedule: next, matched };
}

export function removeScheduleEvent(events: ScheduleEvent[], idOrTitle: string): {
  schedule: ScheduleEvent[];
  removed?: ScheduleEvent;
} {
  const q = idOrTitle.trim().toLowerCase();
  let removed: ScheduleEvent | undefined;
  const next = events.filter((evt) => {
    const hit = evt.id === idOrTitle || evt.title.toLowerCase().includes(q);
    if (hit && !removed) {
      removed = evt;
      return false;
    }
    return true;
  });
  return { schedule: next, removed };
}

export function addMemoryEntry(
  memories: MemoryEntry[],
  input: { content: string; category?: MemoryCategory }
): { memories: MemoryEntry[]; entry?: MemoryEntry; error?: string } {
  const content = input.content.trim();
  if (!content) {
    return { memories, error: 'Memory note cannot be empty.' };
  }
  const entry: MemoryEntry = {
    id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    category: input.category ?? 'preference',
    content,
    updatedAt: new Date().toISOString().slice(0, 10),
  };
  return {
    memories: [entry, ...memories],
    entry,
  };
}

export function updateMemoryEntry(
  memories: MemoryEntry[],
  idOrQuery: string,
  newContent: string
): { memories: MemoryEntry[]; updated?: MemoryEntry } {
  const trimmed = newContent.trim();
  if (!trimmed) return { memories };
  const q = idOrQuery.trim().toLowerCase();
  let updated: MemoryEntry | undefined;
  const next = memories.map((m) => {
    if (!updated && (m.id === idOrQuery || m.content.toLowerCase().includes(q))) {
      updated = {
        ...m,
        content: trimmed,
        updatedAt: new Date().toISOString().slice(0, 10),
      };
      return updated;
    }
    return m;
  });
  return { memories: next, updated };
}

export function removeMemoryEntry(
  memories: MemoryEntry[],
  idOrQuery: string
): { memories: MemoryEntry[]; removed?: MemoryEntry } {
  const q = idOrQuery.trim().toLowerCase();
  let removed: MemoryEntry | undefined;
  const next = memories.filter((m) => {
    const hit = m.id === idOrQuery || m.content.toLowerCase().includes(q);
    if (hit && !removed) {
      removed = m;
      return false;
    }
    return true;
  });
  return { memories: next, removed };
}

