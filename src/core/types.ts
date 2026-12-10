export type DeviceRoom = 'Workshop' | 'Living Suite' | 'Lab' | 'Perimeter';
export type DeviceCategory = 'lighting' | 'climate' | 'security' | 'power';
export type ColorTemp = 'warm' | 'neutral' | 'cool' | 'daylight';

export interface SmartDevice {
  id: string;
  name: string;
  room: DeviceRoom;
  category: DeviceCategory;
  isOn: boolean;
  level?: number;
  unit?: '%' | '°F' | 'W';
  colorTemp?: ColorTemp;
  locked?: boolean;
  baseWatts: number;
}

export type ScheduleCategory = 'briefing' | 'engineering' | 'personal' | 'security';

export interface ScheduleEvent {
  id: string;
  title: string;
  time: string; // HH:MM (24-hour)
  durationMinutes: number;
  location: string;
  category: ScheduleCategory;
  completed: boolean;
}

export interface DiagnosticCheck {
  id: string;
  name: string;
  subsystem: 'Compute' | 'Memory' | 'Audio' | 'Storage' | 'Privacy';
  status: 'nominal' | 'warning' | 'critical';
  metric: string;
  detail: string;
}

export interface DiagnosticReport {
  timestamp: string;
  mode: 'local-only' | 'host-assisted';
  overallStatus: 'nominal' | 'warning' | 'critical';
  cpuLoadPct: number;
  memoryUsedPct: number;
  memoryDetail: string;
  storageDetail: string;
  audioLatencyMs: number;
  networkEgressBlocked: boolean;
  hostSummary?: string;
  checks: DiagnosticCheck[];
}

export interface TranscriptEntry {
  id: string;
  speaker: 'user' | 'jarvis' | 'system';
  text: string;
  timestamp: string;
  engine: 'local-offline' | 'gemini-cloud' | 'gemini-live';
  actions?: string[];
  sources?: Array<{ title: string; uri: string }>;
}

export type MemoryCategory = 'preference' | 'project' | 'instruction';

export interface MemoryEntry {
  id: string;
  category: MemoryCategory;
  content: string;
  updatedAt: string;
}

export type JarvisVoiceName = 'Charon' | 'Fenrir' | 'Puck' | 'Zephyr' | 'Kore';

export type ConsoleTab = 'console' | 'smart-home' | 'schedule' | 'memory' | 'diagnostics';
