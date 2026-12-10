import { FormEvent, useEffect, useRef, useState } from 'react';
import { ExternalLink, Mic, MicOff, Send } from 'lucide-react';
import { TranscriptEntry } from '../core/types';

interface TranscriptConsoleProps {
  entries: TranscriptEntry[];
  offlinePrivacy: boolean;
  isProcessing: boolean;
  isListening: boolean;
  liveConnected: boolean;
  errorBanner: string | null;
  onSubmitCommand: (text: string) => void;
  onToggleListening: () => void;
  onDismissError: () => void;
  onEnableOfflineMode?: () => void;
}

const QUICK_COMMANDS = [
  'Dim workshop lights to 30%',
  "What's on my schedule?",
  'Run local diagnostics',
  'Remember I prefer Python examples',
];

function FormattedMessageBody({ text }: { text: string }) {
  const segments = text.split(/(```[\s\S]*?```)/g);
  return (
    <div className="space-y-2">
      {segments.map((segment, idx) => {
        if (segment.startsWith('```') && segment.endsWith('```')) {
          const inner = segment.slice(3, -3).replace(/^[a-zA-Z0-9_-]+\n/, '');
          return (
            <pre
              key={idx}
              className="overflow-x-auto rounded border border-slate-800 bg-[#0B111C] p-3 font-mono text-xs leading-relaxed text-cyan-200"
            >
              <code>{inner.trim()}</code>
            </pre>
          );
        }
        if (!segment.trim()) return null;
        return (
          <div key={idx} className="whitespace-pre-wrap break-words">
            {segment.trim()}
          </div>
        );
      })}
    </div>
  );
}

export function TranscriptConsole({
  entries,
  offlinePrivacy,
  isProcessing,
  isListening,
  liveConnected,
  errorBanner,
  onSubmitCommand,
  onToggleListening,
  onDismissError,
  onEnableOfflineMode,
}: TranscriptConsoleProps) {
  const [input, setInput] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [entries.length]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isProcessing) return;
    setInput('');
    onSubmitCommand(trimmed);
  };

  return (
    <div className="flex flex-1 flex-col min-h-0 bg-[#0D1420]">
      {errorBanner && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200"
        >
          <span className="flex-1 min-w-[200px] leading-snug">{errorBanner}</span>
          <div className="flex items-center gap-2 shrink-0">
            {!offlinePrivacy && onEnableOfflineMode && (
              <button
                type="button"
                onClick={onEnableOfflineMode}
                className="h-7 rounded border border-amber-500/50 bg-amber-500/15 px-2.5 text-[11px] font-medium text-amber-200 hover:bg-amber-500/25 transition-colors whitespace-nowrap"
              >
                Use Offline Mode
              </button>
            )}
            <button
              type="button"
              onClick={onDismissError}
              className="text-rose-300 hover:text-white underline whitespace-nowrap shrink-0"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <div
        data-testid="transcript-log"
        className="flex-1 overflow-y-auto px-4 py-3 space-y-3 min-h-[140px]"
      >
        {entries.map((entry) => {
          const isUser = entry.speaker === 'user';
          const isSystem = entry.speaker === 'system';
          const engineTag =
            entry.engine === 'local-offline'
              ? 'Local NLU'
              : entry.engine === 'gemini-live'
                ? 'Live Voice'
                : 'Cloud Relay';

          return (
            <div
              key={entry.id}
              className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
            >
              <div className="mb-1 flex items-center gap-2 font-mono text-[11px] tabular-nums text-slate-500">
                <span
                  className={
                    isUser
                      ? 'text-slate-300'
                      : isSystem
                        ? 'text-slate-400'
                        : offlinePrivacy
                          ? 'text-amber-400'
                          : 'text-cyan-400'
                  }
                >
                  {isUser ? 'Operator' : isSystem ? 'System' : 'JARVIS'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{entry.timestamp}</span>
                {!isUser && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{engineTag}</span>
                  </>
                )}
              </div>

              <div
                className={`max-w-[92%] rounded-lg px-3.5 py-2.5 text-sm leading-relaxed ${
                  isUser
                    ? 'bg-slate-800/80 text-slate-100 border border-slate-700/80'
                    : 'bg-[#070B12] text-slate-200 border border-slate-800/90'
                }`}
              >
                <FormattedMessageBody text={entry.text} />

                {entry.actions && entry.actions.length > 0 && (
                  <div className="mt-2 border-t border-slate-800 pt-1.5 font-mono text-[11px] tabular-nums text-cyan-300/90 space-y-0.5">
                    {entry.actions.map((act, idx) => (
                      <div key={idx}>{act}</div>
                    ))}
                  </div>
                )}

                {entry.sources && entry.sources.length > 0 && (
                  <div className="mt-2 border-t border-slate-800 pt-1.5 space-y-1">
                    <div className="font-mono text-[10px] text-slate-400">Verified Sources</div>
                    {entry.sources.map((src) => (
                      <a
                        key={src.uri}
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1.5 text-xs text-cyan-300 hover:underline truncate"
                      >
                        <ExternalLink className="h-3 w-3 shrink-0" />
                        <span className="truncate">{src.title}</span>
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      <div className="border-t border-slate-800/80 bg-[#070B12]/70 px-4 py-2.5 space-y-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {QUICK_COMMANDS.map((cmd) => (
            <button
              key={cmd}
              type="button"
              onClick={() => onSubmitCommand(cmd)}
              disabled={isProcessing}
              className="h-7 rounded border border-slate-800 bg-[#0D1420] px-2.5 text-xs text-slate-300 hover:border-cyan-500/50 hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0"
            >
              {cmd}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleListening}
            aria-label={isListening ? 'Stop voice capture' : 'Start voice capture'}
            className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded border transition-colors ${
              isListening || liveConnected
                ? 'border-cyan-400 bg-cyan-500/20 text-cyan-300'
                : 'border-slate-700 bg-[#0D1420] text-slate-300 hover:border-slate-500'
            }`}
          >
            {isListening || liveConnected ? (
              <Mic className="h-4 w-4" />
            ) : (
              <MicOff className="h-4 w-4" />
            )}
          </button>

          <label htmlFor="jarvis-command-input" className="sr-only">
            Command JARVIS
          </label>
          <input
            id="jarvis-command-input"
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              offlinePrivacy
                ? 'Issue local command (English/Hinglish, schedule, memory)...'
                : 'Ask JARVIS anything (English, Hindi, Hinglish, code, JEE, smart home)...'
            }
            className="h-10 min-w-0 flex-1 rounded border border-slate-700/80 bg-[#0D1420] px-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
          />

          <button
            type="submit"
            disabled={isProcessing || !input.trim()}
            aria-label="Send command"
            className="inline-flex h-10 items-center gap-1.5 rounded bg-cyan-500 px-4 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            <Send className="h-3.5 w-3.5" />
            <span>Send</span>
          </button>
        </form>
      </div>
    </div>
  );
}
