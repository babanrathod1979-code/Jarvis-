import { useCallback, useEffect, useRef, useState } from 'react';
import { Shield, ShieldAlert } from 'lucide-react';
import { AcousticCore } from './components/AcousticCore';
import { DiagnosticsPanel } from './components/DiagnosticsPanel';
import { MemoryPanel } from './components/MemoryPanel';
import { SchedulePanel } from './components/SchedulePanel';
import { SmartHomePanel } from './components/SmartHomePanel';
import { TranscriptConsole } from './components/TranscriptConsole';
import {
  addMemoryEntry,
  addScheduleEvent,
  applyDeviceControl,
  calculateTotalWatts,
  removeMemoryEntry,
  removeScheduleEvent,
  toggleScheduleEvent,
} from './core/actions';
import {
  PcmStreamPlayer,
  pcmFloat32ToBase64,
  speakOfflineBrowserVoice,
} from './core/audioEngine';
import { runLocalBrowserDiagnostics } from './core/diagnostics';
import { processLocalCommand } from './core/localJarvisEngine';
import { loadPersistedState, savePersistedState } from './core/storage';
import {
  ColorTemp,
  ConsoleTab,
  DiagnosticReport,
  JarvisVoiceName,
  MemoryCategory,
  MemoryEntry,
  ScheduleCategory,
  ScheduleEvent,
  SmartDevice,
  TranscriptEntry,
} from './core/types';

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString([], {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export default function App() {
  const initialRef = useRef(loadPersistedState());

  const [activeTab, setActiveTab] = useState<ConsoleTab>('console');
  const [devices, setDevices] = useState<SmartDevice[]>(initialRef.current.devices);
  const [schedule, setSchedule] = useState<ScheduleEvent[]>(initialRef.current.schedule);
  const [memories, setMemories] = useState<MemoryEntry[]>(initialRef.current.memories);
  const [offlinePrivacy, setOfflinePrivacy] = useState<boolean>(
    initialRef.current.offlinePrivacy
  );
  const [voiceName, setVoiceName] = useState<JarvisVoiceName>(initialRef.current.voiceName);
  const [muted, setMuted] = useState<boolean>(initialRef.current.muted);
  const [networkBlockedCount, setNetworkBlockedCount] = useState<number>(0);

  const [diagnostics, setDiagnostics] = useState<DiagnosticReport | null>(null);
  const [isScanning, setIsScanning] = useState<boolean>(false);

  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [isListening, setIsListening] = useState<boolean>(false);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [liveConnected, setLiveConnected] = useState<boolean>(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [transcript, setTranscript] = useState<TranscriptEntry[]>(() => [
    {
      id: 'init-jarvis',
      speaker: 'jarvis',
      text: 'Good day. JARVIS systems are online. How may I assist you today?',
      timestamp: nowTimeLabel(),
      engine: initialRef.current.offlinePrivacy ? 'local-offline' : 'gemini-cloud',
    },
  ]);

  const playerRef = useRef<PcmStreamPlayer | null>(null);
  if (!playerRef.current && typeof window !== 'undefined') {
    playerRef.current = new PcmStreamPlayer();
  }

  const wsRef = useRef<WebSocket | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const micAmpRef = useRef<number>(0);
  const liveOutputBufferRef = useRef<string>('');

  const devicesRef = useRef(devices);
  const scheduleRef = useRef(schedule);
  const memoriesRef = useRef(memories);
  const offlineRef = useRef(offlinePrivacy);
  const mutedRef = useRef(muted);
  const blockedCountRef = useRef(networkBlockedCount);

  devicesRef.current = devices;
  scheduleRef.current = schedule;
  memoriesRef.current = memories;
  offlineRef.current = offlinePrivacy;
  mutedRef.current = muted;
  blockedCountRef.current = networkBlockedCount;

  const incrementBlockedCount = useCallback((): number => {
    const next = blockedCountRef.current + 1;
    blockedCountRef.current = next;
    setNetworkBlockedCount(next);
    return next;
  }, []);

  // Persist core user state in localStorage
  useEffect(() => {
    savePersistedState({
      devices,
      schedule,
      memories,
      offlinePrivacy,
      voiceName,
      muted,
    });
  }, [devices, schedule, memories, offlinePrivacy, voiceName, muted]);

  const appendTranscript = useCallback((entry: Omit<TranscriptEntry, 'id' | 'timestamp'>) => {
    setTranscript((prev) => [
      ...prev,
      {
        ...entry,
        id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: nowTimeLabel(),
      },
    ]);
  }, []);

  const stopLiveVoiceSession = useCallback(() => {
    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // Ignore disconnect error
      }
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }
    if (inputAudioCtxRef.current) {
      void inputAudioCtxRef.current.close().catch(() => {});
      inputAudioCtxRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // Ignore ws close error
      }
      wsRef.current = null;
    }
    micAmpRef.current = 0;
    setIsListening(false);
    setLiveConnected(false);
    setIsSpeaking(false);
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopLiveVoiceSession();
      playerRef.current?.stopAll();
    };
  }, [stopLiveVoiceSession]);

  const executeDiagnosticsScan = useCallback(
    async (overrideOffline?: boolean) => {
      const isOffline = overrideOffline ?? offlineRef.current;
      setIsScanning(true);
      let hostStats = null;
      let currentBlocked = blockedCountRef.current;

      if (isOffline) {
        currentBlocked = incrementBlockedCount();
      } else {
        try {
          const resp = await fetch('/api/diagnostics');
          if (resp.ok) {
            hostStats = await resp.json();
          }
        } catch {
          // Fall back cleanly to browser-local probe if host endpoint unreachable
        }
      }

      const report = await runLocalBrowserDiagnostics({
        devices: devicesRef.current,
        offlinePrivacy: isOffline,
        networkBlockedCount: currentBlocked,
        hostStats,
      });

      setDiagnostics(report);
      setIsScanning(false);
      return report;
    },
    [incrementBlockedCount]
  );

  // Run initial diagnostics scan on load
  useEffect(() => {
    void executeDiagnosticsScan(initialRef.current.offlinePrivacy);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync live session context whenever devices/schedule/memories update during an active voice link
  useEffect(() => {
    if (liveConnected && wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'syncState',
          devices,
          schedule,
          memories,
        })
      );
    }
  }, [devices, schedule, memories, liveConnected]);

  const speakTextResponse = useCallback(
    async (text: string, forceLocal: boolean) => {
      if (mutedRef.current || !text.trim()) return;
      setIsSpeaking(true);
      try {
        if (forceLocal) {
          await speakOfflineBrowserVoice(text);
        } else {
          const resp = await fetch('/api/jarvis/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text, voiceName }),
          });
          if (resp.ok) {
            const data = (await resp.json()) as { audioBase64?: string };
            if (data.audioBase64 && playerRef.current) {
              await playerRef.current.playWavBase64(data.audioBase64);
            }
          } else {
            await speakOfflineBrowserVoice(text);
          }
        }
      } catch {
        await speakOfflineBrowserVoice(text);
      } finally {
        setIsSpeaking(false);
      }
    },
    [voiceName]
  );

  const handleToggleOfflinePrivacy = useCallback(() => {
    setOfflinePrivacy((prev) => {
      const next = !prev;
      offlineRef.current = next;
      if (next) {
        stopLiveVoiceSession();
        playerRef.current?.stopAll();
        incrementBlockedCount();
        appendTranscript({
          speaker: 'system',
          text: 'Offline Privacy Shield engaged. Outbound cloud requests and WebSocket audio relays are severed; local intent engine is active.',
          engine: 'local-offline',
        });
      } else {
        appendTranscript({
          speaker: 'system',
          text: 'Cloud Relay permitted. Gemini conversational intelligence and neural voice output restored.',
          engine: 'gemini-cloud',
        });
      }
      void executeDiagnosticsScan(next);
      return next;
    });
  }, [appendTranscript, executeDiagnosticsScan, incrementBlockedCount, stopLiveVoiceSession]);

  const handleSubmitCommand = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text) return;

      setErrorBanner(null);
      appendTranscript({
        speaker: 'user',
        text,
        engine: offlineRef.current ? 'local-offline' : liveConnected ? 'gemini-live' : 'gemini-cloud',
      });

      if (!mutedRef.current) {
        playerRef.current?.playTone(740, 65);
      }

      // If Live WebSocket session is active and online, forward text straight into Live session
      if (!offlineRef.current && liveConnected && wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ text }));
        return;
      }

      setIsProcessing(true);

      // Strict air-gapped local path when Offline Privacy is active
      if (offlineRef.current) {
        incrementBlockedCount();
        const outcome = processLocalCommand(text, {
          devices: devicesRef.current,
          schedule: scheduleRef.current,
          memories: memoriesRef.current,
          offlinePrivacy: true,
        });

        setDevices(outcome.devices);
        setSchedule(outcome.schedule);
        setMemories(outcome.memories);
        if (typeof outcome.setOfflinePrivacy === 'boolean') {
          setOfflinePrivacy(outcome.setOfflinePrivacy);
        }
        if (outcome.triggerDiagnostics) {
          await executeDiagnosticsScan(true);
        }

        appendTranscript({
          speaker: 'jarvis',
          text: outcome.reply,
          engine: 'local-offline',
          actions: outcome.actions,
        });
        setIsProcessing(false);
        void speakTextResponse(outcome.reply, true);
        return;
      }

      // Cloud Relay path (server-side Gemini with Function Calling & Search Grounding)
      try {
        const resp = await fetch('/api/jarvis/command', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: text,
            devices: devicesRef.current,
            schedule: scheduleRef.current,
            memories: memoriesRef.current,
            history: transcript.slice(-8).map((t) => ({ speaker: t.speaker, text: t.text })),
          }),
        });

        const data = (await resp.json()) as {
          error?: string;
          reply?: string;
          devices?: SmartDevice[];
          schedule?: ScheduleEvent[];
          memories?: MemoryEntry[];
          actions?: string[];
          sources?: Array<{ title: string; uri: string }>;
          triggerDiagnostics?: boolean;
          setOfflinePrivacy?: boolean;
        };

        if (!resp.ok) {
          throw new Error(data.error || 'Unable to reach JARVIS cloud relay.');
        }

        if (Array.isArray(data.devices)) setDevices(data.devices);
        if (Array.isArray(data.schedule)) setSchedule(data.schedule);
        if (Array.isArray(data.memories)) setMemories(data.memories);
        if (typeof data.setOfflinePrivacy === 'boolean') {
          setOfflinePrivacy(data.setOfflinePrivacy);
        }
        if (data.triggerDiagnostics) {
          await executeDiagnosticsScan(data.setOfflinePrivacy ?? false);
        }

        const reply = data.reply || 'Completed.';
        appendTranscript({
          speaker: 'jarvis',
          text: reply,
          engine: 'gemini-cloud',
          actions: data.actions,
          sources: data.sources,
        });
        setIsProcessing(false);
        void speakTextResponse(reply, Boolean(data.setOfflinePrivacy));
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Cloud request failed.';
        setErrorBanner(msg);
        setIsProcessing(false);
      }
    },
    [
      appendTranscript,
      executeDiagnosticsScan,
      incrementBlockedCount,
      liveConnected,
      speakTextResponse,
      transcript,
    ]
  );

  const startLiveVoiceSession = useCallback(async () => {
    setErrorBanner(null);

    if (offlineRef.current) {
      // Offline Privacy mode: attempt local Web Speech API recognition
      const SpeechRec =
        (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
          .SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

      if (!SpeechRec) {
        setErrorBanner(
          'Local browser speech recognition is unavailable in this environment. Type commands below or disable Offline Privacy for Gemini Live Voice.'
        );
        return;
      }

      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const recognition = new (SpeechRec as any)();
        recognition.lang = 'en-US';
        recognition.interimResults = false;
        setIsListening(true);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        recognition.onresult = (event: any) => {
          const spoken = event.results?.[0]?.[0]?.transcript;
          setIsListening(false);
          if (spoken) {
            void handleSubmitCommand(spoken);
          }
        };
        recognition.onerror = () => {
          setIsListening(false);
          setErrorBanner('Microphone capture could not be completed locally.');
        };
        recognition.onend = () => {
          setIsListening(false);
        };
        recognition.start();
      } catch {
        setIsListening(false);
        setErrorBanner('Unable to start local speech recognition.');
      }
      return;
    }

    // Online Gemini Live Voice session over WebSocket
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/live?voice=${encodeURIComponent(voiceName)}`);
      wsRef.current = ws;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      inputAudioCtxRef.current = inputCtx;
      const source = inputCtx.createMediaStreamSource(stream);
      const processor = inputCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      source.connect(processor);
      processor.connect(inputCtx.destination);

      processor.onaudioprocess = (e) => {
        const samples = e.inputBuffer.getChannelData(0);
        let peak = 0;
        for (let i = 0; i < samples.length; i += 4) {
          const v = Math.abs(samples[i]);
          if (v > peak) peak = v;
        }
        micAmpRef.current = Math.min(1, peak * 3.5);

        if (wsRef.current?.readyState === WebSocket.OPEN) {
          const base64 = pcmFloat32ToBase64(samples);
          wsRef.current.send(JSON.stringify({ audio: base64 }));
        }
      };

      ws.onopen = () => {
        setLiveConnected(true);
        setIsListening(true);
        ws.send(
          JSON.stringify({
            type: 'syncState',
            devices: devicesRef.current,
            schedule: scheduleRef.current,
            memories: memoriesRef.current,
          })
        );
        playerRef.current?.playTone(680, 90);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type: string;
            data?: string;
            text?: string;
            error?: string;
            devices?: SmartDevice[];
            schedule?: ScheduleEvent[];
            memories?: MemoryEntry[];
            actions?: string[];
            triggerDiagnostics?: boolean;
            setOfflinePrivacy?: boolean;
          };

          if (msg.type === 'audio' && msg.data) {
            if (!mutedRef.current) {
              setIsSpeaking(true);
              playerRef.current?.enqueuePcmBase64(msg.data);
            }
          } else if (msg.type === 'interrupted') {
            playerRef.current?.stopAll();
            setIsSpeaking(false);
          } else if (msg.type === 'inputTranscript' && msg.text) {
            appendTranscript({
              speaker: 'user',
              text: msg.text,
              engine: 'gemini-live',
            });
          } else if (msg.type === 'outputTranscript' && msg.text) {
            liveOutputBufferRef.current += msg.text;
          } else if (msg.type === 'turnComplete') {
            setIsSpeaking(false);
            const buffered = liveOutputBufferRef.current.trim();
            if (buffered) {
              appendTranscript({
                speaker: 'jarvis',
                text: buffered,
                engine: 'gemini-live',
              });
              liveOutputBufferRef.current = '';
            }
          } else if (msg.type === 'stateUpdate') {
            if (Array.isArray(msg.devices)) setDevices(msg.devices);
            if (Array.isArray(msg.schedule)) setSchedule(msg.schedule);
            if (Array.isArray(msg.memories)) setMemories(msg.memories);
            if (msg.actions?.length) {
              appendTranscript({
                speaker: 'system',
                text: `Executed ${msg.actions.join(', ')}`,
                engine: 'gemini-live',
              });
            }
            if (typeof msg.setOfflinePrivacy === 'boolean' && msg.setOfflinePrivacy) {
              setOfflinePrivacy(true);
              stopLiveVoiceSession();
            }
            if (msg.triggerDiagnostics) {
              void executeDiagnosticsScan(Boolean(msg.setOfflinePrivacy));
            }
          } else if (msg.type === 'error') {
            setErrorBanner(msg.error || 'Live voice link closed due to an error.');
            stopLiveVoiceSession();
          } else if (msg.type === 'closed') {
            stopLiveVoiceSession();
          }
        } catch {
          // Ignore malformed WS packets
        }
      };

      ws.onerror = () => {
        setErrorBanner('Live voice WebSocket connection failed.');
        stopLiveVoiceSession();
      };
    } catch {
      setErrorBanner(
        'Microphone access was denied or unavailable. You can continue using text commands and audio responses.'
      );
      stopLiveVoiceSession();
    }
  }, [
    appendTranscript,
    executeDiagnosticsScan,
    handleSubmitCommand,
    stopLiveVoiceSession,
    voiceName,
  ]);

  const handleToggleListening = useCallback(() => {
    if (isListening || liveConnected) {
      stopLiveVoiceSession();
    } else {
      void startLiveVoiceSession();
    }
  }, [isListening, liveConnected, startLiveVoiceSession, stopLiveVoiceSession]);

  // Direct UI handlers for Smart Home & Schedule
  const handleToggleDevice = (deviceId: string) => {
    setDevices((prev) =>
      prev.map((d) => {
        if (d.id !== deviceId) return d;
        if (d.category === 'security') {
          return { ...d, locked: !d.locked, isOn: true };
        }
        return { ...d, isOn: !d.isOn };
      })
    );
  };

  const handleChangeLevel = (deviceId: string, level: number) => {
    setDevices((prev) =>
      prev.map((d) =>
        d.id === deviceId
          ? { ...d, level, isOn: d.category === 'climate' ? true : level > 0 }
          : d
      )
    );
  };

  const handleChangeColorTemp = (deviceId: string, colorTemp: ColorTemp) => {
    setDevices((prev) =>
      prev.map((d) => (d.id === deviceId ? { ...d, colorTemp, isOn: true } : d))
    );
  };

  const handleRunScene = (scene: 'workshop-focus' | 'lockdown' | 'evening-relax' | 'all-off') => {
    const res = applyDeviceControl(devices, { scene });
    setDevices(res.devices);
    appendTranscript({
      speaker: 'jarvis',
      text: res.summary,
      engine: offlinePrivacy ? 'local-offline' : 'gemini-cloud',
      actions: res.actions,
    });
    void speakTextResponse(res.summary, offlinePrivacy);
  };

  const handleAddEvent = (input: {
    title: string;
    time: string;
    durationMinutes: number;
    location: string;
    category: ScheduleCategory;
  }): string | null => {
    const res = addScheduleEvent(schedule, input);
    if (res.error) return res.error;
    setSchedule(res.schedule);
    return null;
  };

  const handleToggleComplete = (id: string) => {
    setSchedule((prev) => toggleScheduleEvent(prev, id).schedule);
  };

  const handleRemoveEvent = (id: string) => {
    setSchedule((prev) => removeScheduleEvent(prev, id).schedule);
  };

  const handleAddMemory = (input: { content: string; category: MemoryCategory }): string | null => {
    const res = addMemoryEntry(memories, input);
    if (res.error) return res.error;
    setMemories(res.memories);
    return null;
  };

  const handleRemoveMemory = (id: string) => {
    setMemories((prev) => removeMemoryEntry(prev, id).memories);
  };

  const getAmplitude = useCallback(() => {
    const outAmp = playerRef.current?.getOutputAmplitude() ?? 0;
    if (outAmp > 0.01) return outAmp;
    if (isSpeaking) return 0.45;
    if (isListening) return micAmpRef.current;
    return 0;
  }, [isListening, isSpeaking]);

  const totalWatts = calculateTotalWatts(devices);
  const nextPendingEvent = schedule.find((e) => !e.completed);
  const acousticMode = isListening
    ? 'listening'
    : isSpeaking
      ? 'speaking'
      : isProcessing
        ? 'processing'
        : 'idle';

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden flex flex-col bg-[#070B12] text-slate-100">
      {/* Top Bar Contract: Zone 1 Brand — Zone 2 4 Nav Tabs — Zone 3 1 Primary Action */}
      <header className="md:sticky md:top-0 z-30 flex items-center justify-between gap-4 md:gap-8 border-b border-slate-800/90 bg-[#070B12]/95 px-4 md:px-6 h-14 backdrop-blur-sm">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('console');
          }}
          className="font-display text-lg font-bold tracking-wider text-slate-100 whitespace-nowrap shrink-0"
        >
          J.A.R.V.I.S.
        </a>

        <nav
          aria-label="Console Sections"
          className="hidden md:flex items-center gap-6"
        >
          {(
            [
              { id: 'console', label: 'Console' },
              { id: 'smart-home', label: 'Smart Home' },
              { id: 'schedule', label: 'Schedule' },
              { id: 'memory', label: 'Memory' },
              { id: 'diagnostics', label: 'Diagnostics' },
            ] as Array<{ id: ConsoleTab; label: string }>
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative py-4 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'text-cyan-300 border-b-2 border-cyan-400'
                    : 'text-slate-400 hover:text-slate-100 border-b-2 border-transparent'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={handleToggleListening}
            className={`h-9 rounded px-4 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              isListening || liveConnected
                ? 'bg-rose-500 text-white hover:bg-rose-400'
                : offlinePrivacy
                  ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                  : 'bg-cyan-500 text-slate-950 hover:bg-cyan-400'
            }`}
          >
            {isListening || liveConnected
              ? 'End Voice Link'
              : offlinePrivacy
                ? 'Local Mic'
                : 'Activate Voice'}
          </button>
        </div>
      </header>

      {/* Mobile Section Switcher (prevents top-bar crowding/clipping on 390px viewports) */}
      <nav
        aria-label="Mobile Console Sections"
        className="grid grid-cols-5 border-b border-slate-800/80 bg-[#070B12] md:hidden"
      >
        {(
          [
            { id: 'console', label: 'Console' },
            { id: 'smart-home', label: 'Devices' },
            { id: 'schedule', label: 'Schedule' },
            { id: 'memory', label: 'Memory' },
            { id: 'diagnostics', label: 'System' },
          ] as Array<{ id: ConsoleTab; label: string }>
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`h-11 text-xs font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'border-b-2 border-cyan-400 text-cyan-300 bg-[#0D1420]/60'
                  : 'border-b-2 border-transparent text-slate-400'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      {/* Workspace Telemetry & Offline Privacy Toolbar */}
      <div className="border-b border-slate-800/80 bg-[#0D1420]/80 px-4 md:px-6 py-2.5">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleToggleOfflinePrivacy}
              aria-pressed={offlinePrivacy}
              className={`inline-flex h-8 items-center gap-2 rounded border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                offlinePrivacy
                  ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                  : 'border-slate-700 bg-[#070B12] text-slate-200 hover:border-cyan-500/50'
              }`}
            >
              {offlinePrivacy ? (
                <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
              ) : (
                <Shield className="h-3.5 w-3.5 text-cyan-400" />
              )}
              <span>
                {offlinePrivacy ? 'Offline Privacy: Active' : 'Offline Privacy: Off'}
              </span>
            </button>

            <span className="font-mono text-xs tabular-nums text-slate-400">
              {offlinePrivacy
                ? `Air-Gapped · ${networkBlockedCount} External Calls Blocked`
                : 'Cloud Relay Active · Server-Isolated Key'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs tabular-nums text-slate-400">
            <span>Facility Load: {totalWatts} W</span>
            <span className="hidden sm:inline" aria-hidden="true">
              ·
            </span>
            <span className="truncate max-w-full">
              Next:{' '}
              {nextPendingEvent
                ? `${nextPendingEvent.time} ${nextPendingEvent.title}`
                : 'Schedule Clear'}
            </span>
          </div>
        </div>
      </div>

      {/* Main Content Stage */}
      <main className="mx-auto flex w-full max-w-[1440px] flex-1 min-h-0 flex-col p-4 md:p-5 lg:overflow-hidden">
        {activeTab === 'console' && (
          <div className="grid flex-1 min-h-0 grid-cols-1 gap-4 lg:grid-cols-12 lg:h-full lg:overflow-hidden">
            {/* Left Column: Smart Home Grid (second on mobile, first on desktop) */}
            <div className="order-2 lg:order-1 lg:col-span-4 xl:col-span-3 flex flex-col min-h-0 lg:h-full">
              <SmartHomePanel
                devices={devices}
                onToggleDevice={handleToggleDevice}
                onChangeLevel={handleChangeLevel}
                onChangeColorTemp={handleChangeColorTemp}
                onRunScene={handleRunScene}
              />
            </div>

            {/* Center Column: Acoustic Core + Command Transcript (first on mobile, center on desktop) */}
            <div className="order-1 lg:order-2 lg:col-span-4 xl:col-span-5 flex flex-col min-h-[500px] lg:min-h-0 lg:h-full rounded-lg border border-slate-800/80 bg-[#0D1420] overflow-hidden">
              <AcousticCore
                mode={acousticMode}
                offlinePrivacy={offlinePrivacy}
                muted={muted}
                voiceName={voiceName}
                getAmplitude={getAmplitude}
                onToggleMute={() => {
                  setMuted((m) => {
                    if (!m) playerRef.current?.stopAll();
                    return !m;
                  });
                }}
                onChangeVoice={(v) => setVoiceName(v)}
              />
              <TranscriptConsole
                entries={transcript}
                offlinePrivacy={offlinePrivacy}
                isProcessing={isProcessing}
                isListening={isListening}
                liveConnected={liveConnected}
                errorBanner={errorBanner}
                onSubmitCommand={(txt) => void handleSubmitCommand(txt)}
                onToggleListening={handleToggleListening}
                onDismissError={() => setErrorBanner(null)}
                onEnableOfflineMode={() => {
                  setErrorBanner(null);
                  if (!offlinePrivacy) handleToggleOfflinePrivacy();
                }}
              />
            </div>

            {/* Right Column: Schedule, Memory & Local Diagnostics */}
            <div className="order-3 lg:col-span-4 xl:col-span-4 flex flex-col gap-4 min-h-0 lg:h-full lg:overflow-y-auto pr-0.5">
              <div className="shrink-0">
                <SchedulePanel
                  schedule={schedule}
                  onAddEvent={handleAddEvent}
                  onToggleComplete={handleToggleComplete}
                  onRemoveEvent={handleRemoveEvent}
                />
              </div>
              <div className="shrink-0">
                <MemoryPanel
                  memories={memories}
                  onAddMemory={handleAddMemory}
                  onRemoveMemory={handleRemoveMemory}
                />
              </div>
              <div className="shrink-0">
                <DiagnosticsPanel
                  report={diagnostics}
                  isScanning={isScanning}
                  offlinePrivacy={offlinePrivacy}
                  networkBlockedCount={networkBlockedCount}
                  onRunDiagnostics={() => void executeDiagnosticsScan()}
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === 'smart-home' && (
          <div className="flex-1 min-h-0">
            <SmartHomePanel
              devices={devices}
              onToggleDevice={handleToggleDevice}
              onChangeLevel={handleChangeLevel}
              onChangeColorTemp={handleChangeColorTemp}
              onRunScene={handleRunScene}
              expanded
            />
          </div>
        )}

        {activeTab === 'schedule' && (
          <div className="mx-auto w-full max-w-3xl flex-1">
            <SchedulePanel
              schedule={schedule}
              onAddEvent={handleAddEvent}
              onToggleComplete={handleToggleComplete}
              onRemoveEvent={handleRemoveEvent}
            />
          </div>
        )}

        {activeTab === 'memory' && (
          <div className="mx-auto w-full max-w-3xl flex-1">
            <MemoryPanel
              memories={memories}
              onAddMemory={handleAddMemory}
              onRemoveMemory={handleRemoveMemory}
            />
          </div>
        )}

        {activeTab === 'diagnostics' && (
          <div className="mx-auto w-full max-w-3xl flex-1">
            <DiagnosticsPanel
              report={diagnostics}
              isScanning={isScanning}
              offlinePrivacy={offlinePrivacy}
              networkBlockedCount={networkBlockedCount}
              onRunDiagnostics={() => void executeDiagnosticsScan()}
            />
          </div>
        )}
      </main>
    </div>
  );
}
