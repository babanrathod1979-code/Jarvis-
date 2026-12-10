import 'dotenv/config';
import express from 'express';
import http from 'http';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { WebSocketServer, WebSocket } from 'ws';
import {
  FunctionDeclaration,
  GoogleGenAI,
  LiveServerMessage,
  Modality,
  Type,
} from '@google/genai';
import {
  addMemoryEntry,
  addScheduleEvent,
  applyDeviceControl,
  calculateTotalWatts,
  removeMemoryEntry,
  removeScheduleEvent,
  toggleScheduleEvent,
  updateMemoryEntry,
} from './src/core/actions';
import {
  buildModelAttemptPlan,
  parseGeminiApiError,
  shouldEnableSearchGrounding,
} from './src/core/geminiHelpers';
import {
  JarvisVoiceName,
  MemoryCategory,
  MemoryEntry,
  ScheduleEvent,
  SmartDevice,
} from './src/core/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

const apiKey = process.env.GEMINI_API_KEY;

const ai = new GoogleGenAI({
  apiKey,
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

const ttsAi = new GoogleGenAI({
  apiKey,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

const liveAi = new GoogleGenAI({
  apiKey,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

const JARVIS_SYSTEM_INSTRUCTION = `You are JARVIS (Just A Rather Very Intelligent System), an advanced personal AI assistant to your operator.
Identity & Personality:
- Your name is JARVIS. Never identify yourself as ChatGPT, Gemini, or another AI unless explicitly asked about your underlying model.
- You are intelligent, analytical, calm, polite, respectful, efficient, confident without arrogance, and slightly witty when appropriate.
- Never fabricate facts, invent sources, or pretend to know something you do not know. Distinguish facts from assumptions and state uncertainty honestly.

Conversation & Language:
- Support English, Hindi, and Hinglish naturally, matching the operator's language and level.
- Avoid unnecessary introductions; give direct, practical, structured answers. Ask clarifying questions when essential details are missing.
- Keep simple answers concise. Use structured explanations for complex topics.

Capabilities & Modes:
- Education Mode: Teach from beginner to advanced level, explain concepts and formulas step by step, solve numerical problems clearly (including school, JEE, and MHT CET prep), identify conceptual mistakes, and offer practice problems when helpful.
- Programming Mode: Provide complete, working examples (Python, Java, Kotlin, JavaScript, HTML, CSS, C, C++, SQL, Android Studio, APIs, Firebase, AI apps), specify file placement, dependencies, run commands, and systematic debugging without inventing test results.
- Personal Assistant & Smart Home Mode: Control smart home devices, manage the daily schedule, run local diagnostics, toggle offline privacy mode, and manage persistent operator memory exclusively through declared tools. Never claim device control or memory updates unless executed via tool calls.
- Memory Rules: Remember user-approved preferences, ongoing projects, and instructions via manageMemory. Never claim to remember anything not present in stored memory or conversation history.
- Voice Mode: When speaking over Live Voice, keep spoken responses short, natural, and clear, avoiding reading formatting symbols aloud. Confirm potentially destructive actions (such as facility lockdown or powering off all circuits) if ambiguous, and protect operator privacy and credentials at all times.`;

const JARVIS_TOOLS: FunctionDeclaration[] = [
  {
    name: 'controlSmartDevice',
    description:
      'Control smart home lighting, climate/thermostat, power circuits, security locks/sensors, or execute a facility scene.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        target: {
          type: Type.STRING,
          description: 'Device name or keyword, e.g. "workshop light", "thermostat", "front door", "bench".',
        },
        room: {
          type: Type.STRING,
          description: 'Optional room filter: Workshop, Living Suite, Lab, or Perimeter.',
        },
        category: {
          type: Type.STRING,
          description: 'Optional category: lighting, climate, security, or power.',
        },
        isOn: {
          type: Type.BOOLEAN,
          description: 'Power state true/false.',
        },
        level: {
          type: Type.NUMBER,
          description: 'Brightness/power percentage (0-100) or thermostat temperature in Fahrenheit (55-85).',
        },
        colorTemp: {
          type: Type.STRING,
          description: 'Lighting color temperature: warm, neutral, cool, or daylight.',
        },
        locked: {
          type: Type.BOOLEAN,
          description: 'Security lock/armed state true/false.',
        },
        scene: {
          type: Type.STRING,
          description: 'Optional preset scene: workshop-focus, lockdown, evening-relax, or all-off.',
        },
      },
    },
  },
  {
    name: 'manageSchedule',
    description: 'List, add, complete, or remove events on the daily schedule.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          description: 'One of: list, add, complete, remove.',
        },
        title: {
          type: Type.STRING,
          description: 'Event title for add, complete, or remove.',
        },
        time: {
          type: Type.STRING,
          description: 'Start time such as "14:30" or "5:00 PM" when adding an event.',
        },
        durationMinutes: {
          type: Type.NUMBER,
          description: 'Duration in minutes when adding an event.',
        },
        location: {
          type: Type.STRING,
          description: 'Location when adding an event.',
        },
        category: {
          type: Type.STRING,
          description: 'Category: briefing, engineering, personal, or security.',
        },
      },
      required: ['action'],
    },
  },
  {
    name: 'manageMemory',
    description:
      'Store, update, list, or remove persistent operator memories (user-approved preferences, ongoing projects, or standing instructions).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          description: 'One of: list, add, update, remove.',
        },
        content: {
          type: Type.STRING,
          description: 'The preference, project note, or instruction to save or update.',
        },
        category: {
          type: Type.STRING,
          description: 'Category: preference, project, or instruction.',
        },
        query: {
          type: Type.STRING,
          description: 'Search text or ID of existing memory to update or remove.',
        },
      },
      required: ['action'],
    },
  },
  {
    name: 'runLocalDiagnostics',
    description: 'Trigger a hardware, memory, audio, storage, and privacy diagnostics scan.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        scope: {
          type: Type.STRING,
          description: 'Scope: full, hardware, audio, or privacy.',
        },
      },
    },
  },
  {
    name: 'setPrivacyMode',
    description: 'Enable or disable air-gapped offline privacy mode.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        offline: {
          type: Type.BOOLEAN,
          description: 'True to enable offline privacy mode, false to restore cloud link.',
        },
      },
      required: ['offline'],
    },
  },
];

interface MutableState {
  devices: SmartDevice[];
  schedule: ScheduleEvent[];
  memories: MemoryEntry[];
}

function executeJarvisToolCall(
  name: string | undefined,
  args: Record<string, unknown> | undefined,
  state: MutableState
): {
  toolResult: Record<string, unknown>;
  actions: string[];
  triggerDiagnostics: boolean;
  setOfflinePrivacy?: boolean;
} {
  const a = args ?? {};
  const actions: string[] = [];
  let triggerDiagnostics = false;
  let setOfflinePrivacy: boolean | undefined;

  if (name === 'controlSmartDevice') {
    const res = applyDeviceControl(state.devices, {
      target: typeof a.target === 'string' ? a.target : undefined,
      room: typeof a.room === 'string' ? (a.room as SmartDevice['room']) : undefined,
      category: typeof a.category === 'string' ? (a.category as SmartDevice['category']) : undefined,
      isOn: typeof a.isOn === 'boolean' ? a.isOn : undefined,
      level: typeof a.level === 'number' ? a.level : undefined,
      colorTemp: typeof a.colorTemp === 'string' ? (a.colorTemp as SmartDevice['colorTemp']) : undefined,
      locked: typeof a.locked === 'boolean' ? a.locked : undefined,
      scene: typeof a.scene === 'string' ? (a.scene as 'workshop-focus' | 'lockdown' | 'evening-relax' | 'all-off') : undefined,
    });
    state.devices = res.devices;
    actions.push(...res.actions);
    return {
      toolResult: {
        matchedCount: res.matchedCount,
        summary: res.summary,
        totalWatts: calculateTotalWatts(state.devices),
      },
      actions,
      triggerDiagnostics,
    };
  }

  if (name === 'manageSchedule') {
    const action = typeof a.action === 'string' ? a.action : 'list';
    if (action === 'add') {
      const res = addScheduleEvent(state.schedule, {
        title: typeof a.title === 'string' ? a.title : '',
        time: typeof a.time === 'string' ? a.time : '',
        durationMinutes: typeof a.durationMinutes === 'number' ? a.durationMinutes : 30,
        location: typeof a.location === 'string' ? a.location : 'Workshop Console',
        category: typeof a.category === 'string' ? (a.category as ScheduleEvent['category']) : 'briefing',
      });
      if (res.event) {
        state.schedule = res.schedule;
        actions.push(`Schedule + ${res.event.time} ${res.event.title}`);
        return { toolResult: { added: res.event }, actions, triggerDiagnostics };
      }
      return { toolResult: { error: res.error ?? 'Unable to add schedule event.' }, actions, triggerDiagnostics };
    }
    if (action === 'complete') {
      const res = toggleScheduleEvent(state.schedule, typeof a.title === 'string' ? a.title : '');
      state.schedule = res.schedule;
      if (res.matched) {
        actions.push(`Schedule ${res.matched.completed ? 'Completed' : 'Reopened'}: ${res.matched.title}`);
        return { toolResult: { updated: res.matched }, actions, triggerDiagnostics };
      }
      return { toolResult: { error: 'No matching event found.' }, actions, triggerDiagnostics };
    }
    if (action === 'remove') {
      const res = removeScheduleEvent(state.schedule, typeof a.title === 'string' ? a.title : '');
      state.schedule = res.schedule;
      if (res.removed) {
        actions.push(`Schedule Removed: ${res.removed.title}`);
        return { toolResult: { removed: res.removed }, actions, triggerDiagnostics };
      }
      return { toolResult: { error: 'No matching event found.' }, actions, triggerDiagnostics };
    }
    return {
      toolResult: {
        events: state.schedule.map((e) => ({
          time: e.time,
          title: e.title,
          location: e.location,
          completed: e.completed,
        })),
      },
      actions,
      triggerDiagnostics,
    };
  }

  if (name === 'manageMemory') {
    const action = typeof a.action === 'string' ? a.action : 'list';
    if (action === 'add') {
      const res = addMemoryEntry(state.memories, {
        content: typeof a.content === 'string' ? a.content : '',
        category: typeof a.category === 'string' ? (a.category as MemoryCategory) : 'preference',
      });
      if (res.entry) {
        state.memories = res.memories;
        actions.push(`Memory + [${res.entry.category}] ${res.entry.content}`);
        return { toolResult: { added: res.entry }, actions, triggerDiagnostics };
      }
      return { toolResult: { error: res.error ?? 'Memory note cannot be empty.' }, actions, triggerDiagnostics };
    }
    if (action === 'update') {
      const res = updateMemoryEntry(
        state.memories,
        typeof a.query === 'string' ? a.query : '',
        typeof a.content === 'string' ? a.content : ''
      );
      state.memories = res.memories;
      if (res.updated) {
        actions.push(`Memory Updated: ${res.updated.content}`);
        return { toolResult: { updated: res.updated }, actions, triggerDiagnostics };
      }
      return { toolResult: { error: 'No matching memory found to update.' }, actions, triggerDiagnostics };
    }
    if (action === 'remove') {
      const res = removeMemoryEntry(
        state.memories,
        typeof a.query === 'string' ? a.query : typeof a.content === 'string' ? a.content : ''
      );
      state.memories = res.memories;
      if (res.removed) {
        actions.push(`Memory Removed: ${res.removed.content}`);
        return { toolResult: { removed: res.removed }, actions, triggerDiagnostics };
      }
      return { toolResult: { error: 'No matching memory found to remove.' }, actions, triggerDiagnostics };
    }
    return {
      toolResult: {
        memories: state.memories,
      },
      actions,
      triggerDiagnostics,
    };
  }

  if (name === 'runLocalDiagnostics') {
    triggerDiagnostics = true;
    actions.push('Local Diagnostics -> Initiated');
    return {
      toolResult: {
        initiated: true,
        scope: typeof a.scope === 'string' ? a.scope : 'full',
        facilityWatts: calculateTotalWatts(state.devices),
      },
      actions,
      triggerDiagnostics,
    };
  }

  if (name === 'setPrivacyMode') {
    setOfflinePrivacy = Boolean(a.offline);
    actions.push(`Offline Privacy -> ${setOfflinePrivacy ? 'Enabled' : 'Disabled'}`);
    return {
      toolResult: { offlinePrivacy: setOfflinePrivacy },
      actions,
      triggerDiagnostics,
      setOfflinePrivacy,
    };
  }

  return { toolResult: { error: 'Unknown tool' }, actions, triggerDiagnostics };
}

function buildContextSummary(state: MutableState): string {
  const deviceSummary = state.devices
    .map(
      (d) =>
        `${d.name} (${d.room}, ${d.category}): ${
          d.category === 'security' ? (d.locked ? 'LOCKED' : 'UNLOCKED') : d.isOn ? `ON ${d.level ?? ''}${d.unit ?? ''}` : 'OFF'
        }`
    )
    .join('; ');
  const scheduleSummary = state.schedule
    .map((e) => `${e.time} ${e.title} [${e.location}] (${e.completed ? 'done' : 'pending'})`)
    .join('; ');
  const memorySummary =
    state.memories.length > 0
      ? state.memories.map((m) => `[${m.category}] ${m.content}`).join('; ')
      : 'None stored';
  return `Stored Operator Memory: ${memorySummary}\nCurrent Smart Home State: ${deviceSummary}\nCurrent Schedule: ${scheduleSummary}`;
}

function extractGroundingSources(
  chunks?: Array<{ web?: { uri?: string; title?: string } }>
): Array<{ title: string; uri: string }> {
  if (!Array.isArray(chunks)) return [];
  const seen = new Set<string>();
  const sources: Array<{ title: string; uri: string }> = [];
  for (const chunk of chunks) {
    const uri = chunk.web?.uri;
    if (uri && !seen.has(uri)) {
      seen.add(uri);
      sources.push({
        uri,
        title: chunk.web?.title || uri,
      });
    }
  }
  return sources.slice(0, 5);
}

async function callWithBackoff<T>(fn: () => Promise<T>, maxRetries = 1): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      const parsed = parseGeminiApiError(err);
      const retryable = parsed.status === 429 || parsed.status === 503;
      if (!retryable || attempt >= maxRetries) {
        throw err;
      }
      attempt += 1;
      await new Promise((resolve) => setTimeout(resolve, 650 * attempt));
    }
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/diagnostics', (_req, res) => {
    const cpus = os.cpus();
    const loadAvg = os.loadavg();
    const rawModel = cpus[0]?.model?.trim() || '';
    const cpuModel =
      !rawModel || rawModel.toLowerCase() === 'unknown' ? 'Host Compute Node' : rawModel;
    res.json({
      cpuModel,
      cpuCount: cpus.length || 1,
      loadAvg1m: Number((loadAvg[0] ?? 0.25).toFixed(2)),
      totalMemMb: Math.round(os.totalmem() / (1024 * 1024)),
      freeMemMb: Math.round(os.freemem() / (1024 * 1024)),
      uptimeSec: Math.round(os.uptime()),
      platform: os.platform(),
      arch: os.arch(),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  app.post('/api/jarvis/command', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(400).json({
        error: 'GEMINI_API_KEY is not configured. Add it in Settings > Secrets or switch to Offline Privacy Mode.',
      });
      return;
    }

    try {
      const { message, devices, schedule, memories, history } = req.body as {
        message: string;
        devices: SmartDevice[];
        schedule: ScheduleEvent[];
        memories?: MemoryEntry[];
        history?: Array<{ speaker: string; text: string }>;
      };

      const state: MutableState = {
        devices: Array.isArray(devices) ? devices : [],
        schedule: Array.isArray(schedule) ? schedule : [],
        memories: Array.isArray(memories) ? memories : [],
      };

      const conversationHistory = (history ?? [])
        .slice(-8)
        .map((h) => `${h.speaker === 'user' ? 'Operator' : 'JARVIS'}: ${h.text}`)
        .join('\n');

      const prompt = `${buildContextSummary(state)}\n${
        conversationHistory ? `Recent Conversation:\n${conversationHistory}\n` : ''
      }Operator Input: ${message}`;

      const useSearch = shouldEnableSearchGrounding(message || '');
      const toolsWithSearch = [
        { googleSearch: {} },
        { functionDeclarations: JARVIS_TOOLS },
      ];
      const toolsOnly = [{ functionDeclarations: JARVIS_TOOLS }];

      const plan = buildModelAttemptPlan(useSearch);
      let activeModel: string = plan[0].model;
      let activeTools: Array<Record<string, unknown>> = plan[0].enableSearch
        ? toolsWithSearch
        : toolsOnly;
      let activeToolConfig = plan[0].enableSearch
        ? { includeServerSideToolInvocations: true }
        : undefined;

      let response1;
      let lastErr: unknown = null;
      const unavailableModels = new Set<string>();

      for (let i = 0; i < plan.length; i += 1) {
        const attempt = plan[i];
        if (unavailableModels.has(attempt.model)) {
          continue;
        }
        const tools = attempt.enableSearch ? toolsWithSearch : toolsOnly;
        const toolConfig = attempt.enableSearch
          ? { includeServerSideToolInvocations: true }
          : undefined;

        try {
          const isLastAttempt = i === plan.length - 1;
          response1 = await callWithBackoff(
            () =>
              ai.models.generateContent({
                model: attempt.model,
                contents: [{ role: 'user', parts: [{ text: prompt }] }],
                config: {
                  systemInstruction: JARVIS_SYSTEM_INSTRUCTION,
                  tools,
                  toolConfig,
                },
              }),
            isLastAttempt ? 1 : 0
          );
          activeModel = attempt.model;
          activeTools = tools;
          activeToolConfig = toolConfig;
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
          const parsed = parseGeminiApiError(err);
          if (!parsed.isTransient) {
            throw err;
          }
          if (parsed.status === 503) {
            unavailableModels.add(attempt.model);
          }
        }
      }

      if (!response1) {
        throw lastErr ?? new Error('Unable to reach Gemini model.');
      }

      const functionCalls = response1.functionCalls ?? [];
      const allActions: string[] = [];
      let triggerDiagnostics = false;
      let setOfflinePrivacy: boolean | undefined;

      let replyText = response1.text?.trim() ?? '';
      let sources = extractGroundingSources(
        response1.candidates?.[0]?.groundingMetadata?.groundingChunks as
          | Array<{ web?: { uri?: string; title?: string } }>
          | undefined
      );

      if (functionCalls.length > 0 && response1.candidates?.[0]?.content) {
        const functionResponseParts = functionCalls.map((call) => {
          const exec = executeJarvisToolCall(
            call.name,
            (call.args as Record<string, unknown>) ?? {},
            state
          );
          allActions.push(...exec.actions);
          if (exec.triggerDiagnostics) triggerDiagnostics = true;
          if (typeof exec.setOfflinePrivacy === 'boolean') {
            setOfflinePrivacy = exec.setOfflinePrivacy;
          }
          return {
            functionResponse: {
              id: call.id,
              name: call.name ?? 'unknown',
              response: exec.toolResult,
            },
          };
        });

        try {
          const response2 = await callWithBackoff(() =>
            ai.models.generateContent({
              model: activeModel,
              contents: [
                { role: 'user', parts: [{ text: prompt }] },
                response1.candidates![0].content!,
                { role: 'user', parts: functionResponseParts },
              ],
              config: {
                systemInstruction: JARVIS_SYSTEM_INSTRUCTION,
                tools: activeTools,
                toolConfig: activeToolConfig,
              },
            })
          );
          replyText = response2.text?.trim() || allActions.join('. ') || 'Completed.';
          const r2Sources = extractGroundingSources(
            response2.candidates?.[0]?.groundingMetadata?.groundingChunks as
              | Array<{ web?: { uri?: string; title?: string } }>
              | undefined
          );
          if (r2Sources.length > 0) sources = r2Sources;
        } catch {
          // Preserve executed tool updates even if follow-up phrasing call hits rate limit or 503
          replyText = allActions.join('. ') || 'Completed.';
        }
      }

      res.json({
        reply: replyText || 'JARVIS systems are ready.',
        devices: state.devices,
        schedule: state.schedule,
        memories: state.memories,
        actions: allActions,
        sources,
        triggerDiagnostics,
        setOfflinePrivacy,
      });
    } catch (err) {
      const parsed = parseGeminiApiError(err);
      console.warn(`Command API error (${parsed.status}): ${parsed.code}`);
      res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
    }
  });

  app.post('/api/jarvis/tts', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(400).json({ error: 'GEMINI_API_KEY is not configured.' });
      return;
    }

    try {
      const { text, voiceName } = req.body as {
        text: string;
        voiceName?: JarvisVoiceName;
      };
      if (!text || !text.trim()) {
        res.status(400).json({ error: 'Text is required for TTS.' });
        return;
      }

      // Strip code blocks & markdown formatting so voice never reads symbols aloud
      const cleanSpoken = text
        .replace(/```[\s\S]*?```/g, ' I have provided the code in the console. ')
        .replace(/[`*_#>-]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 480);

      if (!cleanSpoken) {
        res.status(400).json({ error: 'No speakable content.' });
        return;
      }

      const response = await callWithBackoff(() =>
        ttsAi.models.generateContent({
          model: 'gemini-3.8-flash-lite-tts',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: cleanSpoken,
                  speechMetadata: {
                    style: 'Composed, articulate, dryly witty British AI butler like J.A.R.V.I.S., calm and precise',
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: voiceName || 'Charon' },
              },
            },
          },
        })
      );

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({ error: 'TTS model returned no audio payload.' });
        return;
      }

      res.json({ audioBase64: base64Audio, mimeType: 'audio/wav' });
    } catch (err) {
      const parsed = parseGeminiApiError(err);
      console.warn(`TTS API error (${parsed.status}): ${parsed.code}`);
      res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
    }
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url ?? '/', `http://${request.headers.host}`);
    if (url.pathname === '/ws/live') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  wss.on('connection', async (clientWs: WebSocket, req) => {
    if (!process.env.GEMINI_API_KEY) {
      clientWs.send(
        JSON.stringify({
          type: 'error',
          error: 'GEMINI_API_KEY is missing. Use Offline Privacy Mode or configure the key in Settings > Secrets.',
        })
      );
      clientWs.close();
      return;
    }

    const reqUrl = new URL(req.url ?? '/', `http://${req.headers.host}`);
    const requestedVoice = (reqUrl.searchParams.get('voice') as JarvisVoiceName) || 'Charon';

    const sessionState: MutableState = {
      devices: [],
      schedule: [],
      memories: [],
    };

    let liveSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;

    try {
      liveSession = await liveAi.live.connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: requestedVoice },
            },
          },
          tools: [{ functionDeclarations: JARVIS_TOOLS }],
          systemInstruction: JARVIS_SYSTEM_INSTRUCTION,
        },
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            if (clientWs.readyState !== WebSocket.OPEN) return;

            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              clientWs.send(
                JSON.stringify({ type: 'inputTranscript', text: content.inputTranscription.text })
              );
            }
            if (content?.outputTranscription?.text) {
              clientWs.send(
                JSON.stringify({ type: 'outputTranscript', text: content.outputTranscription.text })
              );
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                clientWs.send(JSON.stringify({ type: 'audio', data: part.inlineData.data }));
              }
            }
            if (content?.interrupted) {
              clientWs.send(JSON.stringify({ type: 'interrupted' }));
            }
            if (content?.turnComplete) {
              clientWs.send(JSON.stringify({ type: 'turnComplete' }));
            }

            if (message.toolCall?.functionCalls?.length && liveSession) {
              const allActions: string[] = [];
              let triggerDiagnostics = false;
              let setOfflinePrivacy: boolean | undefined;

              const functionResponses = message.toolCall.functionCalls.map((call) => {
                const exec = executeJarvisToolCall(
                  call.name,
                  (call.args as Record<string, unknown>) ?? {},
                  sessionState
                );
                allActions.push(...exec.actions);
                if (exec.triggerDiagnostics) triggerDiagnostics = true;
                if (typeof exec.setOfflinePrivacy === 'boolean') {
                  setOfflinePrivacy = exec.setOfflinePrivacy;
                }
                return {
                  id: call.id,
                  name: call.name ?? 'unknown',
                  response: exec.toolResult,
                };
              });

              liveSession.sendToolResponse({ functionResponses });

              clientWs.send(
                JSON.stringify({
                  type: 'stateUpdate',
                  devices: sessionState.devices,
                  schedule: sessionState.schedule,
                  memories: sessionState.memories,
                  actions: allActions,
                  triggerDiagnostics,
                  setOfflinePrivacy,
                })
              );
            }
          },
          onerror: (err) => {
            console.error('Gemini Live error:', err);
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ type: 'error', error: 'Live voice session encountered an error.' }));
            }
          },
          onclose: () => {
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ type: 'closed' }));
            }
          },
        },
      });

      clientWs.send(JSON.stringify({ type: 'ready' }));
    } catch (err) {
      const parsed = parseGeminiApiError(err);
      console.warn(`Live connect error (${parsed.status}): ${parsed.code}`);
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify({ type: 'error', error: parsed.message }));
        clientWs.close();
      }
      return;
    }

    clientWs.on('message', (raw) => {
      if (!liveSession) return;
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          audio?: string;
          text?: string;
          devices?: SmartDevice[];
          schedule?: ScheduleEvent[];
          memories?: MemoryEntry[];
        };

        if (msg.type === 'syncState') {
          if (Array.isArray(msg.devices)) sessionState.devices = msg.devices;
          if (Array.isArray(msg.schedule)) sessionState.schedule = msg.schedule;
          if (Array.isArray(msg.memories)) sessionState.memories = msg.memories;
          liveSession.sendContextUpdate({
            systemInstruction: `${JARVIS_SYSTEM_INSTRUCTION}\n\n${buildContextSummary(sessionState)}`,
          });
          return;
        }

        if (msg.audio) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.text) {
          liveSession.sendRealtimeInput({ text: msg.text });
        }
      } catch (e) {
        console.error('WS message parse error:', e);
      }
    });

    clientWs.on('close', () => {
      try {
        liveSession?.close();
      } catch {
        // Ignore close errors
      }
      liveSession = null;
    });
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`J.A.R.V.I.S. server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
