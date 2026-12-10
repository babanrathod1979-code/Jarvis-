import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildModelAttemptPlan,
  parseGeminiApiError,
  shouldEnableSearchGrounding,
} from './geminiHelpers';

test('shouldEnableSearchGrounding avoids grounding on smart home/schedule commands and enables on web queries', () => {
  assert.equal(shouldEnableSearchGrounding('Dim workshop lights to 30%'), false);
  assert.equal(shouldEnableSearchGrounding('Schedule briefing at 5:30 PM'), false);
  assert.equal(shouldEnableSearchGrounding('Explain Newton second law for JEE'), false);
  assert.equal(shouldEnableSearchGrounding('What is the latest SpaceX launch news?'), true);
  assert.equal(shouldEnableSearchGrounding('What is the weather in Mumbai today?'), true);
});

test('parseGeminiApiError parses 429 RESOURCE_EXHAUSTED cleanly into user-facing guidance', () => {
  const err = new Error(
    'ApiError: {"error":{"code":429,"message":"You exceeded your current quota","status":"RESOURCE_EXHAUSTED"}}'
  );
  const parsed = parseGeminiApiError(err);
  assert.equal(parsed.status, 429);
  assert.equal(parsed.code, 'RESOURCE_EXHAUSTED');
  assert.equal(parsed.isQuotaOrRateLimit, true);
  assert.equal(parsed.isTransient, true);
  assert.ok(parsed.message.includes('Settings > Secrets'));
  assert.ok(parsed.message.includes('Offline Privacy Mode'));
});

test('parseGeminiApiError parses 503 UNAVAILABLE cleanly into user-facing guidance', () => {
  const err = new Error(
    '{"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}'
  );
  const parsed = parseGeminiApiError(err);
  assert.equal(parsed.status, 503);
  assert.equal(parsed.code, 'UNAVAILABLE');
  assert.equal(parsed.isQuotaOrRateLimit, false);
  assert.equal(parsed.isTransient, true);
  assert.ok(parsed.message.includes('high demand'));
  assert.ok(parsed.message.includes('Offline Privacy Mode'));
});

test('parseGeminiApiError handles 403 permission error cleanly', () => {
  const err = new Error('PERMISSION_DENIED: invalid key');
  const parsed = parseGeminiApiError(err);
  assert.equal(parsed.status, 403);
  assert.equal(parsed.isQuotaOrRateLimit, false);
  assert.equal(parsed.isTransient, false);
});

test('buildModelAttemptPlan provides clean fallback chain', () => {
  const searchPlan = buildModelAttemptPlan(true);
  assert.equal(searchPlan.length, 4);
  assert.deepEqual(searchPlan[0], { model: 'gemini-4-hydrogen', enableSearch: true });
  assert.deepEqual(searchPlan[searchPlan.length - 1], {
    model: 'gemini-3.5-flash-lite',
    enableSearch: false,
  });

  const localPlan = buildModelAttemptPlan(false);
  assert.deepEqual(localPlan, [
    { model: 'gemini-4-hydrogen', enableSearch: false },
    { model: 'gemini-3.5-flash-lite', enableSearch: false },
  ]);
});
