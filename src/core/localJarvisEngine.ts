import {
  addMemoryEntry,
  addScheduleEvent,
  applyDeviceControl,
  calculateTotalWatts,
  normalizeTimeString,
  removeMemoryEntry,
  removeScheduleEvent,
  toggleScheduleEvent,
} from './actions';
import { ColorTemp, MemoryCategory, MemoryEntry, ScheduleEvent, SmartDevice } from './types';

export interface LocalCommandContext {
  devices: SmartDevice[];
  schedule: ScheduleEvent[];
  memories?: MemoryEntry[];
  offlinePrivacy: boolean;
}

export interface LocalCommandOutcome {
  reply: string;
  devices: SmartDevice[];
  schedule: ScheduleEvent[];
  memories: MemoryEntry[];
  actions: string[];
  triggerDiagnostics?: boolean;
  setOfflinePrivacy?: boolean;
}

export function processLocalCommand(
  rawInput: string,
  ctx: LocalCommandContext
): LocalCommandOutcome {
  const input = rawInput.trim();
  const lower = input.toLowerCase();
  let devices = ctx.devices;
  let schedule = ctx.schedule;
  let memories = ctx.memories ?? [];
  const actions: string[] = [];
  const replyParts: string[] = [];
  let triggerDiagnostics = false;
  let setOfflinePrivacy: boolean | undefined;

  if (!input) {
    return {
      reply: 'Awaiting your instruction.',
      devices,
      schedule,
      memories,
      actions,
    };
  }

  // 1. Privacy Mode commands (English + Hinglish)
  if (
    /\b(enable|activate|turn on|engage|chalu|on karo)\b.*\b(offline|privacy)\b/.test(lower) ||
    /\bgo dark\b/.test(lower)
  ) {
    setOfflinePrivacy = true;
    actions.push('Offline Privacy -> Enabled');
    replyParts.push(
      'Offline privacy shield engaged. External network telemetry and cloud relays are severed; all processing is now strictly local.'
    );
  } else if (
    /\b(disable|turn off|exit|band karo)\b.*\b(offline|privacy)\b/.test(lower) ||
    /\bgo online\b/.test(lower)
  ) {
    setOfflinePrivacy = false;
    actions.push('Offline Privacy -> Disabled');
    replyParts.push('Cloud relay restored. Online intelligence and neural voice are available.');
  }

  // 2. Persistent Memory Commands (English + Hinglish)
  const rememberMatch = input.match(
    /^(?:please\s+)?(?:remember(?:\s+that)?|save\s+memory|yaad\s+rakho(?:\s+ki)?|note\s+that)\s+(.+)$/i
  );
  if (rememberMatch) {
    const content = rememberMatch[1].trim();
    const category: MemoryCategory = /\b(project|building|app|exam|jee|cet)\b/i.test(content)
      ? 'project'
      : /\b(always|never|respond|format|explain|teach)\b/i.test(content)
        ? 'instruction'
        : 'preference';
    const res = addMemoryEntry(memories, { content, category });
    if (res.entry) {
      memories = res.memories;
      actions.push(`Memory Saved (${category}) -> ${res.entry.content}`);
      replyParts.push(`Understood. I have stored that in persistent memory: "${res.entry.content}".`);
    }
  } else if (
    /\b(forget|delete memory|remove memory|bhool jao)\b/i.test(lower) &&
    !/\b(schedule|event|meeting)\b/i.test(lower)
  ) {
    const query = input
      .replace(/.*?\b(forget|delete memory|remove memory|bhool jao)\b\s*(?:about|that)?\s*/i, '')
      .trim();
    if (query) {
      const res = removeMemoryEntry(memories, query);
      if (res.removed) {
        memories = res.memories;
        actions.push(`Memory Removed -> ${res.removed.content}`);
        replyParts.push(`Removed "${res.removed.content}" from persistent memory.`);
      } else {
        replyParts.push('No matching entry was found in persistent memory.');
      }
    }
  } else if (/\b(what do you remember|show memories|my memory|recall|kya yaad hai)\b/i.test(lower)) {
    if (memories.length === 0) {
      replyParts.push('No operator preferences or project notes are currently stored in memory.');
    } else {
      const summary = memories
        .slice(0, 4)
        .map((m) => `[${m.category}] ${m.content}`)
        .join('; ');
      replyParts.push(`Stored memory (${memories.length}): ${summary}.`);
    }
  }

  // 3. Diagnostics commands (English + Hinglish)
  if (
    /\b(diagnostic|diagnostics|scan|health|system check|telemetry|cpu|memory audit|privacy audit|chalao)\b/.test(
      lower
    ) &&
    !/\b(what do you remember|save memory|forget)\b/.test(lower)
  ) {
    if (/\b(diagnostic|diagnostics|scan|health|system check|telemetry|cpu|privacy audit)\b/.test(lower)) {
      triggerDiagnostics = true;
      const totalWatts = calculateTotalWatts(devices);
      actions.push('Local Diagnostics -> Initiated');
      replyParts.push(
        `Running local subsystem diagnostics now. Current facility load is ${totalWatts} watts, with ${ctx.offlinePrivacy ? 'zero external egress permitted' : 'standard network telemetry'}.`
      );
    }
  }

  // 4. Compound or single Smart Home commands (English + Hinglish)
  const clauses = input.split(/\s*(?:\band\b|\baur\b|,|;)\s*/i).filter(Boolean);
  for (const clause of clauses) {
    const c = clause.toLowerCase();

    if (/\b(lockdown|security protocol|seal perimeter)\b/.test(c)) {
      const res = applyDeviceControl(devices, { scene: 'lockdown' });
      devices = res.devices;
      actions.push(...res.actions);
      replyParts.push(res.summary);
      continue;
    }
    if (/\b(workshop mode|workshop focus|focus protocol)\b/.test(c)) {
      const res = applyDeviceControl(devices, { scene: 'workshop-focus' });
      devices = res.devices;
      actions.push(...res.actions);
      replyParts.push(res.summary);
      continue;
    }
    if (/\b(evening mode|evening relax|relax mode)\b/.test(c)) {
      const res = applyDeviceControl(devices, { scene: 'evening-relax' });
      devices = res.devices;
      actions.push(...res.actions);
      replyParts.push(res.summary);
      continue;
    }
    if (/\b(all lights off|lights out|power down all|sab lights band)\b/.test(c)) {
      const res = applyDeviceControl(devices, { scene: 'all-off' });
      devices = res.devices;
      actions.push(...res.actions);
      replyParts.push(res.summary);
      continue;
    }

    // Locks & Security (English + Hinglish)
    if (
      /\b(lock|secure|arm|unlock|disarm|band|kholo)\b/.test(c) &&
      /\b(door|lock|perimeter|sensor|camera|security|darwaza)\b/.test(c)
    ) {
      const shouldLock = !/\b(unlock|disarm|kholo)\b/.test(c);
      const target = /\b(sensor|camera)\b/.test(c) ? 'sensor' : 'front door';
      const res = applyDeviceControl(devices, { target, locked: shouldLock });
      if (res.matchedCount > 0) {
        devices = res.devices;
        actions.push(...res.actions);
        replyParts.push(
          shouldLock
            ? `Secured ${res.actions.map((a) => a.split(' -> ')[0]).join(' and ')}.`
            : `Unlocked ${res.actions.map((a) => a.split(' -> ')[0]).join(' and ')}.`
        );
      }
      continue;
    }

    // Thermostat / Climate
    if (/\b(thermostat|temperature|temp|climate|heat|cool|ac)\b/.test(c)) {
      const numMatch = c.match(/(\d{2})/);
      const room = c.includes('lab') ? 'Lab' : c.includes('living') || c.includes('suite') ? 'Living Suite' : undefined;
      const temp = numMatch ? parseInt(numMatch[1], 10) : c.includes('cool') ? 66 : c.includes('warm') ? 73 : 70;
      const res = applyDeviceControl(devices, {
        target: room ? `${room} thermostat` : 'thermostat',
        room,
        category: 'climate',
        level: temp,
      });
      if (res.matchedCount > 0) {
        devices = res.devices;
        actions.push(...res.actions);
        replyParts.push(res.summary);
      }
      continue;
    }

    // Lights / Bench Power (English + Hinglish: band karo / chalu karo / kar do)
    if (/\b(light|lights|lighting|lamp|dim|brighten|bench|power|array|batti)\b/.test(c)) {
      const pctMatch = c.match(/(\d{1,3})\s*%?/);
      const isOff = /\b(off|extinguish|shut down|kill|band)\b/.test(c);
      const isOn = /\b(on|enable|activate|energize|chalu|jalao)\b/.test(c);
      const colorTempMatch = c.match(/\b(warm|cool|daylight|neutral)\b/);
      const colorTemp = colorTempMatch ? (colorTempMatch[1] as ColorTemp) : undefined;
      const room = c.includes('workshop')
        ? 'Workshop'
        : c.includes('lab')
          ? 'Lab'
          : c.includes('living') || c.includes('suite')
            ? 'Living Suite'
            : undefined;
      const category = c.includes('bench') ? 'power' : 'lighting';
      const level = pctMatch ? parseInt(pctMatch[1], 10) : isOff ? 0 : undefined;

      const res = applyDeviceControl(devices, {
        target: c.includes('bench') ? 'bench' : room ? `${room} light` : 'light',
        room,
        category,
        isOn: isOff ? false : isOn ? true : undefined,
        level,
        colorTemp,
      });
      if (res.matchedCount > 0) {
        devices = res.devices;
        actions.push(...res.actions);
        replyParts.push(res.summary);
      }
    }
  }

  // 5. Schedule Management (English + Hinglish)
  const scheduleAddMatch = input.match(
    /(?:schedule|add|book|create|remind me(?: to)?)\s+(?:an?\s+)?(.+?)\s+(?:at|for)\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\b/i
  );
  if (scheduleAddMatch) {
    const rawTitle = scheduleAddMatch[1]
      .replace(/^(?:meeting|event|briefing|task)\s+(?:called|named|with)?\s*/i, '')
      .trim();
    const rawTime = scheduleAddMatch[2];
    const parsedTime = normalizeTimeString(rawTime);
    if (parsedTime && rawTitle) {
      const durationMatch = input.match(/for\s+(\d{1,3})\s*(?:min|minutes|m)\b/i);
      const res = addScheduleEvent(schedule, {
        title: rawTitle.charAt(0).toUpperCase() + rawTitle.slice(1),
        time: parsedTime,
        durationMinutes: durationMatch ? parseInt(durationMatch[1], 10) : 30,
        location: lower.includes('lab') ? 'Holo-Lab' : 'Workshop Console',
        category: lower.includes('security') ? 'security' : 'briefing',
      });
      if (res.event) {
        schedule = res.schedule;
        actions.push(`Schedule + ${res.event.time} ${res.event.title}`);
        replyParts.push(
          `Scheduled "${res.event.title}" at ${res.event.time} for ${res.event.durationMinutes} minutes.`
        );
      }
    }
  } else if (/\b(complete|finish|mark done|check off)\b/.test(lower)) {
    const targetTitle = input.replace(/.*?\b(complete|finish|mark done|check off)\b\s*/i, '').trim();
    if (targetTitle) {
      const res = toggleScheduleEvent(schedule, targetTitle);
      if (res.matched) {
        schedule = res.schedule;
        actions.push(`Schedule ${res.matched.completed ? 'Completed' : 'Reopened'}: ${res.matched.title}`);
        replyParts.push(`Marked "${res.matched.title}" as ${res.matched.completed ? 'completed' : 'pending'}.`);
      }
    }
  } else if (
    /\b(cancel|delete|remove)\b/.test(lower) &&
    /\b(schedule|event|meeting|briefing|test|sync|sweep)\b/.test(lower)
  ) {
    const targetTitle = input
      .replace(/.*?\b(cancel|delete|remove)\b\s*(?:the\s+)?(?:event|meeting|schedule)?\s*/i, '')
      .trim();
    if (targetTitle && actions.length === 0) {
      const res = removeScheduleEvent(schedule, targetTitle);
      if (res.removed) {
        schedule = res.schedule;
        actions.push(`Schedule Removed: ${res.removed.title}`);
        replyParts.push(`Removed "${res.removed.title}" from today's itinerary.`);
      }
    }
  } else if (
    /\b(schedule|agenda|itinerary|calendar|brief me|what.*next|meetings|dikhao|aaj ka plan)\b/.test(lower)
  ) {
    const upcoming = schedule.filter((e) => !e.completed);
    if (upcoming.length === 0) {
      replyParts.push('Your itinerary is clear for the remainder of the day.');
    } else {
      const listText = upcoming
        .slice(0, 3)
        .map((e) => `${e.time} ${e.title} (${e.location})`)
        .join('; ');
      replyParts.push(
        `You have ${upcoming.length} pending ${upcoming.length === 1 ? 'commitment' : 'commitments'}: ${listText}.`
      );
    }
  }

  // 6. Fallback / Status / Greetings
  if (replyParts.length === 0) {
    if (/\b(hello|hi|hey|jarvis|morning|evening|status|report|namaste)\b/.test(lower)) {
      const activeCount = devices.filter((d) => d.isOn).length;
      const pendingEvents = schedule.filter((e) => !e.completed);
      const nextEvt = pendingEvents[0];
      const watts = calculateTotalWatts(devices);
      replyParts.push(
        `Good day. JARVIS systems are online: ${activeCount} of ${devices.length} devices active drawing ${watts} watts${
          nextEvt ? `, and your next scheduled item is ${nextEvt.title} at ${nextEvt.time}` : ''
        }. ${ctx.offlinePrivacy ? 'Operating in local offline privacy mode.' : 'Cloud intelligence ready.'}`
      );
    } else {
      replyParts.push(
        `In Offline Privacy mode, I handle smart home controls, schedule management, persistent memory ("Remember that..."), and local diagnostics locally. Switch Offline Privacy off for full reasoning, coding, education, and web research.`
      );
    }
  }

  return {
    reply: replyParts.join(' '),
    devices,
    schedule,
    memories,
    actions,
    triggerDiagnostics,
    setOfflinePrivacy,
  };
}
