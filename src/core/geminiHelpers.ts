export interface ParsedGeminiError {
  status: number;
  code: string;
  message: string;
  isQuotaOrRateLimit: boolean;
  isTransient: boolean;
}

export function shouldEnableSearchGrounding(message: string): boolean {
  const lower = message.toLowerCase();
  // Skip search grounding for obvious smart-home, schedule, memory, or local diagnostics directives
  if (
    /\b(light|lights|lamp|thermostat|temp|temperature|lock|unlock|door|sensor|camera|bench|lockdown|schedule|calendar|itinerary|remember|forget|memory|diagnostic|diagnostics|offline|privacy)\b/.test(
      lower
    ) &&
    !/\b(latest|news|weather|price|stock|score|who won|search|google|current|today's news)\b/.test(lower)
  ) {
    return false;
  }
  return /\b(latest|news|weather|price|stock|score|who won|search|google|current|currently|2025|2026|2027|release|released|winner|ceo|population|live)\b/.test(
    lower
  );
}

export function parseGeminiApiError(err: unknown): ParsedGeminiError {
  const raw = err instanceof Error ? err.message : String(err ?? 'Unknown API error');
  const lower = raw.toLowerCase();
  const statusProp =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : NaN;

  let detectedStatus = Number.isFinite(statusProp) ? statusProp : 500;
  let detectedCode = '';

  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    detectedStatus = 429;
    detectedCode = 'RESOURCE_EXHAUSTED';
  } else if (
    raw.includes('503') ||
    raw.includes('UNAVAILABLE') ||
    lower.includes('high demand') ||
    lower.includes('overloaded')
  ) {
    detectedStatus = 503;
    detectedCode = 'UNAVAILABLE';
  } else if (raw.includes('403') || raw.includes('PERMISSION_DENIED')) {
    detectedStatus = 403;
    detectedCode = 'PERMISSION_DENIED';
  } else if (raw.includes('400') || raw.includes('API_KEY_INVALID') || raw.includes('INVALID_ARGUMENT')) {
    detectedStatus = 400;
    detectedCode = 'INVALID_ARGUMENT';
  } else if (raw.includes('404') || raw.includes('NOT_FOUND')) {
    detectedStatus = 404;
    detectedCode = 'NOT_FOUND';
  }

  if (detectedStatus === 429) {
    return {
      status: 429,
      code: detectedCode || 'RESOURCE_EXHAUSTED',
      isQuotaOrRateLimit: true,
      isTransient: true,
      message:
        'Gemini API quota or rate limit exceeded (429). Check your plan or select a billing-enabled key in Settings > Secrets, or switch to Offline Privacy Mode for local-only commands.',
    };
  }

  if (detectedStatus === 503) {
    return {
      status: 503,
      code: detectedCode || 'UNAVAILABLE',
      isQuotaOrRateLimit: false,
      isTransient: true,
      message:
        'Gemini cloud relay is temporarily experiencing high demand (503). Please try again in a moment, or switch to Offline Privacy Mode for local-only commands.',
    };
  }

  if (detectedStatus === 403 || detectedCode === 'API_KEY_INVALID') {
    return {
      status: detectedStatus,
      code: detectedCode || 'PERMISSION_DENIED',
      isQuotaOrRateLimit: false,
      isTransient: false,
      message:
        'Gemini API key was rejected or lacks permission. Please verify your key in Settings > Secrets, or switch to Offline Privacy Mode.',
    };
  }

  return {
    status: detectedStatus >= 400 && detectedStatus < 600 ? detectedStatus : 500,
    code: detectedCode || 'UPSTREAM_ERROR',
    isQuotaOrRateLimit: false,
    isTransient: false,
    message: raw.length > 220 ? `${raw.slice(0, 220)}...` : raw,
  };
}

export interface ModelAttempt {
  model: 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite';
  enableSearch: boolean;
}

export function buildModelAttemptPlan(useSearch: boolean): ModelAttempt[] {
  if (useSearch) {
    return [
      { model: 'gemini-4-hydrogen', enableSearch: true },
      { model: 'gemini-4-hydrogen', enableSearch: false },
      { model: 'gemini-3.5-flash-lite', enableSearch: true },
      { model: 'gemini-3.5-flash-lite', enableSearch: false },
    ];
  }
  return [
    { model: 'gemini-4-hydrogen', enableSearch: false },
    { model: 'gemini-3.5-flash-lite', enableSearch: false },
  ];
}
