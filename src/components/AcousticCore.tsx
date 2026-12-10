import { useEffect, useRef } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { JarvisVoiceName } from '../core/types';

interface AcousticCoreProps {
  mode: 'idle' | 'listening' | 'speaking' | 'processing';
  offlinePrivacy: boolean;
  muted: boolean;
  voiceName: JarvisVoiceName;
  getAmplitude: () => number;
  onToggleMute: () => void;
  onChangeVoice: (voice: JarvisVoiceName) => void;
}

const VOICES: Array<{ id: JarvisVoiceName; label: string }> = [
  { id: 'Charon', label: 'Charon · Deep Measured' },
  { id: 'Fenrir', label: 'Fenrir · Crisp Baritone' },
  { id: 'Puck', label: 'Puck · Agile Neutral' },
  { id: 'Zephyr', label: 'Zephyr · Clear Alto' },
  { id: 'Kore', label: 'Kore · Precision Calm' },
];

export function AcousticCore({
  mode,
  offlinePrivacy,
  muted,
  voiceName,
  getAmplitude,
  onToggleMute,
  onChangeVoice,
}: AcousticCoreProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const modeRef = useRef(mode);
  const offlineRef = useRef(offlinePrivacy);
  const getAmpRef = useRef(getAmplitude);

  modeRef.current = mode;
  offlineRef.current = offlinePrivacy;
  getAmpRef.current = getAmplitude;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let phase = 0;

    const drawFrame = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const size = 216;
      if (canvas.width !== size * dpr || canvas.height !== size * dpr) {
        canvas.width = size * dpr;
        canvas.height = size * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, size, size);

      const cx = size / 2;
      const cy = size / 2;
      const currentMode = modeRef.current;
      const isOffline = offlineRef.current;
      const amp = currentMode === 'speaking' || currentMode === 'listening' ? getAmpRef.current() : 0;

      const primaryColor = isOffline ? '#F59E0B' : '#22D3EE';
      const secondaryColor = isOffline ? 'rgba(245, 158, 11, 0.28)' : 'rgba(34, 211, 238, 0.24)';
      const trackColor = 'rgba(148, 163, 184, 0.16)';

      // Outer calibrated tick ring
      const outerR = 92;
      ctx.strokeStyle = trackColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < 48; i += 1) {
        const angle = (i / 48) * Math.PI * 2;
        const isMajor = i % 6 === 0;
        const inner = outerR - (isMajor ? 7 : 3.5);
        ctx.strokeStyle = isMajor ? secondaryColor : trackColor;
        ctx.lineWidth = isMajor ? 1.5 : 1;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
        ctx.lineTo(cx + Math.cos(angle) * outerR, cy + Math.sin(angle) * outerR);
        ctx.stroke();
      }

      // Rotating segmented arc
      const arcOffset = prefersReducedMotion ? 0 : phase * (currentMode === 'processing' ? 2.6 : 0.7);
      ctx.strokeStyle = primaryColor;
      ctx.lineWidth = 2;
      for (let seg = 0; seg < 3; seg += 1) {
        const startA = arcOffset + (seg * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(cx, cy, 74, startA, startA + 1.05);
        ctx.stroke();
      }

      // Radial frequency oscilloscope bars
      const barCount = 36;
      const baseBarR = 46;
      const breath = prefersReducedMotion ? 0.1 : Math.sin(phase * 1.4) * 0.08 + 0.12;
      const activeBoost =
        currentMode === 'speaking'
          ? 0.35 + amp * 0.65
          : currentMode === 'listening'
            ? 0.25 + amp * 0.55
            : currentMode === 'processing'
              ? 0.3
              : breath;

      for (let i = 0; i < barCount; i += 1) {
        const angle = (i / barCount) * Math.PI * 2 - Math.PI / 2;
        const wave = Math.abs(Math.sin(phase * 2.3 + i * 0.55)) * activeBoost;
        const barLen = 4 + wave * 20;
        ctx.strokeStyle = primaryColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(angle) * baseBarR, cy + Math.sin(angle) * baseBarR);
        ctx.lineTo(
          cx + Math.cos(angle) * (baseBarR + barLen),
          cy + Math.sin(angle) * (baseBarR + barLen)
        );
        ctx.stroke();
      }

      // Inner precision core ring
      ctx.strokeStyle = secondaryColor;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, 34, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = primaryColor;
      ctx.font = '600 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label =
        currentMode === 'listening'
          ? 'LISTEN'
          : currentMode === 'speaking'
            ? 'VOICE'
            : currentMode === 'processing'
              ? 'PARSE'
              : isOffline
                ? 'LOCAL'
                : 'READY';
      ctx.fillText(label, cx, cy);

      ctx.restore();

      phase += 0.032;
      if (!prefersReducedMotion) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    drawFrame();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);

  const statusLabel =
    mode === 'listening'
      ? 'Microphone Active · 16 kHz Capture'
      : mode === 'speaking'
        ? offlinePrivacy
          ? 'Speaking · Local Web Speech'
          : 'Speaking · Gemini Audio Output'
        : mode === 'processing'
          ? 'Evaluating Command & Tools'
          : offlinePrivacy
            ? 'Local Privacy Engine · Air-Gapped'
            : 'Standby · Neural Relay Ready';

  return (
    <section
      aria-label="Acoustic Voice Core"
      className="flex flex-col items-center border-b border-slate-800/80 bg-[#0D1420] px-5 py-4"
    >
      <div className="flex w-full items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-sm font-semibold tracking-wide text-slate-100">
            Acoustic Core
          </h2>
          <p className="font-mono text-xs tabular-nums text-slate-400">
            {statusLabel}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="jarvis-voice-select" className="sr-only">
            Voice Profile
          </label>
          <select
            id="jarvis-voice-select"
            value={voiceName}
            disabled={offlinePrivacy}
            onChange={(e) => onChangeVoice(e.target.value as JarvisVoiceName)}
            title={offlinePrivacy ? 'Voice profile applies in Cloud Relay mode' : 'Select JARVIS voice profile'}
            className="h-9 rounded border border-slate-700/80 bg-[#070B12] px-2.5 text-xs text-slate-200 focus:border-cyan-400 focus:outline-none disabled:opacity-50"
          >
            {VOICES.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute audio output' : 'Mute audio output'}
            className={`inline-flex h-9 w-9 items-center justify-center rounded border transition-colors whitespace-nowrap shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400 ${
              muted
                ? 'border-amber-500/50 bg-amber-500/10 text-amber-300'
                : 'border-slate-700/80 bg-[#070B12] text-slate-200 hover:border-slate-600'
            }`}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <div className="my-2 flex items-center justify-center">
        <canvas
          ref={canvasRef}
          data-testid="acoustic-core-canvas"
          width={216}
          height={216}
          className="h-[192px] w-[192px]"
        />
      </div>
    </section>
  );
}
