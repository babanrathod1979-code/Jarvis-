import { Activity, RefreshCw, ShieldCheck } from 'lucide-react';
import { DiagnosticReport } from '../core/types';

interface DiagnosticsPanelProps {
  report: DiagnosticReport | null;
  isScanning: boolean;
  offlinePrivacy: boolean;
  networkBlockedCount: number;
  onRunDiagnostics: () => void;
}

export function DiagnosticsPanel({
  report,
  isScanning,
  offlinePrivacy,
  networkBlockedCount,
  onRunDiagnostics,
}: DiagnosticsPanelProps) {
  return (
    <section
      aria-label="Local Diagnostics and Privacy"
      className="flex flex-col bg-[#0D1420] border border-slate-800/80 rounded-lg overflow-hidden"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-800/80 px-4 py-3">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-100">
            Local Diagnostics
          </h2>
          <p className="font-mono text-xs tabular-nums text-slate-400">
            {report
              ? `Scanned ${report.timestamp} · ${
                  report.mode === 'local-only' ? 'Local Probe' : 'Host + Local'
                }`
              : 'Awaiting Scan'}
          </p>
        </div>

        <button
          type="button"
          onClick={onRunDiagnostics}
          disabled={isScanning}
          aria-label="Run Local Diagnostics"
          className="inline-flex h-8 items-center gap-1.5 rounded border border-slate-700 bg-[#070B12] px-3 text-xs font-medium text-slate-100 hover:border-cyan-400 hover:text-cyan-300 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isScanning ? 'animate-spin' : ''}`} />
          <span>{isScanning ? 'Scanning' : 'Run Scan'}</span>
        </button>
      </div>

      {report ? (
        <div className="p-4 space-y-4">
          <div className="grid grid-cols-3 gap-2 border border-slate-800/80 bg-[#070B12] rounded p-3">
            <div>
              <div className="text-[11px] text-slate-400">CPU Load</div>
              <div className="font-mono text-lg font-semibold tabular-nums text-slate-100">
                {report.cpuLoadPct}%
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Memory</div>
              <div className="font-mono text-lg font-semibold tabular-nums text-slate-100">
                {report.memoryUsedPct}%
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Audio Latency</div>
              <div className="font-mono text-lg font-semibold tabular-nums text-cyan-300">
                {report.audioLatencyMs.toFixed(1)} ms
              </div>
            </div>
          </div>

          <div
            className={`flex items-center justify-between gap-3 rounded border px-3 py-2 text-xs ${
              offlinePrivacy
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                : 'border-slate-800 bg-[#070B12] text-slate-300'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span className="truncate font-medium">
                {offlinePrivacy
                  ? 'Offline Privacy Shield Active'
                  : 'Cloud Voice Relay Permitted'}
              </span>
            </div>
            <span className="font-mono tabular-nums whitespace-nowrap shrink-0">
              {offlinePrivacy ? `${networkBlockedCount} Blocked` : 'Egress Open'}
            </span>
          </div>

          <div className="divide-y divide-slate-800/70 border-t border-slate-800/70">
            {report.checks.map((chk) => {
              const statusBadge =
                chk.status === 'nominal'
                  ? { symbol: '●', label: 'Nominal', cls: 'text-emerald-400' }
                  : chk.status === 'warning'
                    ? { symbol: '▲', label: 'Warning', cls: 'text-amber-400' }
                    : { symbol: '✖', label: 'Critical', cls: 'text-rose-400' };

              return (
                <div key={chk.id} className="py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-200">{chk.name}</span>
                    <span className={`font-mono text-xs whitespace-nowrap shrink-0 ${statusBadge.cls}`}>
                      {statusBadge.symbol} {statusBadge.label}
                    </span>
                  </div>
                  <div className="mt-0.5 font-mono text-xs tabular-nums text-slate-400">
                    {chk.metric}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">{chk.detail}</div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center gap-2 p-6 text-center">
          <Activity className="h-5 w-5 text-slate-500" />
          <p className="text-sm text-slate-300">Run a local hardware and privacy check.</p>
        </div>
      )}
    </section>
  );
}
