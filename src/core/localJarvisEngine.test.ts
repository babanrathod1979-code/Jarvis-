import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addMemoryEntry,
  addScheduleEvent,
  applyDeviceControl,
  calculateTotalWatts,
  normalizeTimeString,
  removeMemoryEntry,
  removeScheduleEvent,
  toggleScheduleEvent,
  updateMemoryEntry,
} from './actions';
import { processLocalCommand } from './localJarvisEngine';
import { INITIAL_DEVICES, INITIAL_SCHEDULE } from './seedData';

test('applyDeviceControl adjusts brightness and clamps bounds', () => {
  const res = applyDeviceControl(INITIAL_DEVICES, {
    target: 'workshop light',
    level: 140,
  });
  assert.equal(res.matchedCount, 1);
  const workshopLight = res.devices.find((d) => d.id === 'dev-workshop-lights');
  assert.equal(workshopLight?.level, 100);
  assert.equal(workshopLight?.isOn, true);
});

test('applyDeviceControl executes lockdown scene', () => {
  const res = applyDeviceControl(INITIAL_DEVICES, { scene: 'lockdown' });
  const frontLock = res.devices.find((d) => d.id === 'dev-front-lock');
  const workshopLight = res.devices.find((d) => d.id === 'dev-workshop-lights');
  assert.equal(frontLock?.locked, true);
  assert.equal(workshopLight?.isOn, false);
});

test('calculateTotalWatts reflects active device levels', () => {
  const baseline = calculateTotalWatts(INITIAL_DEVICES);
  assert.ok(baseline > 0);
  const allOff = applyDeviceControl(INITIAL_DEVICES, { scene: 'all-off' });
  const afterOff = calculateTotalWatts(allOff.devices);
  assert.ok(afterOff < baseline);
});

test('schedule normalization, addition, sorting, toggle, and removal', () => {
  assert.equal(normalizeTimeString('5:30 pm'), '17:30');
  assert.equal(normalizeTimeString('12 am'), '00:00');
  assert.equal(normalizeTimeString('25:00'), null);

  const invalid = addScheduleEvent(INITIAL_SCHEDULE, { title: '   ', time: '14:00' });
  assert.ok(invalid.error);

  const added = addScheduleEvent(INITIAL_SCHEDULE, {
    title: 'Mark XLIII Calibration',
    time: '08:15',
    durationMinutes: 45,
    location: 'Workshop',
  });
  assert.equal(added.error, undefined);
  assert.equal(added.schedule[0].title, 'Mark XLIII Calibration');

  const toggled = toggleScheduleEvent(added.schedule, 'Mark XLIII');
  assert.equal(toggled.matched?.completed, true);

  const removed = removeScheduleEvent(toggled.schedule, 'Mark XLIII');
  assert.equal(removed.removed?.title, 'Mark XLIII Calibration');
  assert.equal(removed.schedule.length, INITIAL_SCHEDULE.length);
});

test('persistent memory CRUD helpers add, update, and remove entries', () => {
  const invalid = addMemoryEntry([], { content: '   ' });
  assert.ok(invalid.error);

  const added = addMemoryEntry([], {
    content: 'Operator is preparing for JEE Physics and prefers Python examples',
    category: 'project',
  });
  assert.equal(added.memories.length, 1);

  const updated = updateMemoryEntry(
    added.memories,
    'JEE Physics',
    'Operator is preparing for JEE & MHT CET and prefers Kotlin/Python'
  );
  assert.ok(updated.updated?.content.includes('MHT CET'));

  const removed = removeMemoryEntry(updated.memories, 'MHT CET');
  assert.equal(removed.memories.length, 0);
});

test('processLocalCommand handles compound English and Hinglish commands offline', () => {
  const result = processLocalCommand(
    'Dim the workshop lights to 30% aur front door unlock karo',
    {
      devices: INITIAL_DEVICES,
      schedule: INITIAL_SCHEDULE,
      memories: [],
      offlinePrivacy: true,
    }
  );
  const light = result.devices.find((d) => d.id === 'dev-workshop-lights');
  const lock = result.devices.find((d) => d.id === 'dev-front-lock');
  assert.equal(light?.level, 30);
  assert.equal(lock?.locked, false);
  assert.ok(result.actions.length >= 2);
});

test('processLocalCommand stores memory, schedules event, and triggers diagnostics', () => {
  const memRes = processLocalCommand('Remember that I prefer concise Python code examples', {
    devices: INITIAL_DEVICES,
    schedule: INITIAL_SCHEDULE,
    memories: [],
    offlinePrivacy: true,
  });
  assert.equal(memRes.memories.length, 1);
  assert.ok(memRes.memories[0].content.includes('Python'));

  const schedRes = processLocalCommand('Schedule a briefing with Pepper at 5:30 PM', {
    devices: INITIAL_DEVICES,
    schedule: INITIAL_SCHEDULE,
    memories: memRes.memories,
    offlinePrivacy: true,
  });
  assert.ok(schedRes.schedule.some((e) => e.time === '17:30' && e.title.includes('Pepper')));

  const diagRes = processLocalCommand('Run full local diagnostics', {
    devices: INITIAL_DEVICES,
    schedule: INITIAL_SCHEDULE,
    memories: memRes.memories,
    offlinePrivacy: true,
  });
  assert.equal(diagRes.triggerDiagnostics, true);
});
