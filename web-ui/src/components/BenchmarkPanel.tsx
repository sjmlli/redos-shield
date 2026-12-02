import React, { useState } from 'react';
import type { AnalysisReport, MatcherBenchmarkResult } from '../types/analyzer';

interface BenchmarkPanelProps {
  pattern: string;
  report: AnalysisReport;
  repeatCount: number;
  runDfaMatcher: (pattern: string, input: string) => MatcherBenchmarkResult;
}

interface DataPoint {
  n: number;
  inputLen: number;
  jsMs: number;
  jsTimedOut: boolean;
  rustMs: number;
}

interface BenchmarkState {
  status: 'idle' | 'running' | 'done';
  points: DataPoint[];
  error: string | null;
}

function runWorkerSingle(pattern: string, input: string, timeoutMs: number): Promise<{ timeMs: number; timedOut: boolean; error?: string }> {
  return new Promise((resolve) => {
    const worker = new Worker(new URL('../workers/regexWorker.ts', import.meta.url), {
      type: 'module',
    });

    const timer = window.setTimeout(() => {
      worker.terminate();
      resolve({ timeMs: timeoutMs, timedOut: true });
    }, timeoutMs);

    worker.onmessage = (e: MessageEvent<{ matched: boolean; executionTimeMs: number; error?: string }>) => {
      window.clearTimeout(timer);
      worker.terminate();
      resolve({
        timeMs: e.data.executionTimeMs,
        timedOut: false,
        error: e.data.error,
      });
    };

    worker.onerror = (err) => {
      window.clearTimeout(timer);
      worker.terminate();
      resolve({ timeMs: 0, timedOut: false, error: err.message });
    };

    worker.postMessage({ pattern, input });
  });
}

export const BenchmarkPanel: React.FC<BenchmarkPanelProps> = ({
  pattern,
  report,
  repeatCount,
  runDfaMatcher,
}) => {
  const [bench, setBench] = useState<BenchmarkState>({
    status: 'idle',
    points: [],
    error: null,
  });

  const handleRunBenchmark = async () => {
    setBench({ status: 'running', points: [], error: null });

    const isExp = report.risk_level === 'Exponential';
    const hasPump = report.exploit_pump.length > 0;

    // Select scaling sequence appropriate for Exponential vs Polynomial/Linear regimes
    const baseSteps = isExp
      ? [10, 14, 18, 22, 26, Math.max(30, repeatCount)]
      : [40, 120, 240, 400, 600, 850];

    const uniqueSteps = Array.from(new Set(baseSteps)).sort((a, b) => a - b);
    const collected: DataPoint[] = [];
    let alreadyTimedOut = false;

    for (const n of uniqueSteps) {
      const payload = hasPump
        ? `${report.exploit_prefix}${report.exploit_pump.repeat(n)}${report.exploit_suffix}`
        : `${'a'.repeat(n)}!`;

      let rustRes: MatcherBenchmarkResult;
      try {
        rustRes = runDfaMatcher(pattern, payload);
      } catch (e) {
        rustRes = {
          matched: false,
          execution_time_ms: 0,
          error: e instanceof Error ? e.message : String(e),
        };
      }

      if (alreadyTimedOut) {
        collected.push({
          n,
          inputLen: payload.length,
          jsMs: 1200,
          jsTimedOut: true,
          rustMs: rustRes.execution_time_ms,
        });
        continue;
      }

      const jsRes = await runWorkerSingle(pattern, payload, 1200);
      if (jsRes.error) {
        setBench({ status: 'done', points: [], error: jsRes.error });
        return;
      }

      if (jsRes.timedOut) {
        alreadyTimedOut = true;
      }

      collected.push({
        n,
        inputLen: payload.length,
        jsMs: jsRes.timeMs,
        jsTimedOut: jsRes.timedOut,
        rustMs: rustRes.execution_time_ms,
      });
    }

    setBench({ status: 'done', points: collected, error: null });
  };

  // SVG Chart Geometry
  const chartW = 460;
  const chartH = 175;
  const padL = 48;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;

  const maxY = Math.max(
    1,
    ...bench.points.map((p) => Math.max(p.jsMs, p.rustMs))
  );

  const toCoords = (idx: number, val: number) => {
    const denom = Math.max(1, bench.points.length - 1);
    const x = padL + (idx / denom) * plotW;
    const y = padT + plotH - (val / maxY) * plotH;
    return { x, y };
  };

  const jsPolyline = bench.points
    .map((p, i) => {
      const { x, y } = toCoords(i, p.jsMs);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const rustPolyline = bench.points
    .map((p, i) => {
      const { x, y } = toCoords(i, p.rustMs);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <section className="bg-[var(--bg-surface)] border border-[var(--border-strong)]">
      <div className="border-b border-[var(--border-strong)] px-4 py-2 bg-[var(--bg-subtle)] flex items-center justify-between gap-2">
        <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[var(--text-primary)]">
          SEC. 05 — EMPIRICAL GROWTH CURVE (JS vs. RUST DFA)
        </span>

        <button
          onClick={handleRunBenchmark}
          disabled={!report.is_valid_syntax || bench.status === 'running'}
          className="text-xs font-mono font-semibold bg-[var(--accent-inv-bg)] text-[var(--accent-inv-fg)] hover:opacity-85 disabled:opacity-40 px-3 py-1 transition-opacity cursor-pointer"
        >
          {bench.status === 'running' ? 'PROFILING...' : 'RUN SCALING BENCHMARK'}
        </button>
      </div>

      <div className="p-4 space-y-4">
        <p className="text-xs text-[var(--text-muted)] font-mono">
          Measures wall-clock execution across 6 increasing pump lengths (1,200 ms per-step Worker kill-switch).
        </p>

        {bench.error && (
          <div className="border border-[#DC2626] bg-[#FEF2F2] dark:bg-[#450A0A]/50 text-[#991B1B] dark:text-[#FCA5A5] p-2.5 text-xs font-mono">
            JS RegExp Engine Error: {bench.error}
          </div>
        )}

        {bench.status === 'done' && bench.points.length > 0 && (
          <>
            {/* Technical SVG Line Chart */}
            <div className="border border-[var(--border-strong)] bg-[var(--bg-inset)] p-2">
              <div className="flex items-center justify-between px-2 pb-1 text-[10px] font-mono text-[var(--text-muted)]">
                <span>WALL TIME (ms) vs. PUMP EXPONENT (n)</span>
                <div className="flex items-center gap-4">
                  <span className="flex items-center gap-1.5 text-[#DC2626] dark:text-[#F87171]">
                    <span className="inline-block w-3 h-0.5 bg-[#DC2626] dark:bg-[#F87171]" />
                    JS Backtracking
                  </span>
                  <span className="flex items-center gap-1.5 text-[#059669] dark:text-[#34D399]">
                    <span className="inline-block w-3 h-0.5 bg-[#059669] dark:bg-[#34D399]" />
                    Rust DFA O(n)
                  </span>
                </div>
              </div>

              <svg
                viewBox={`0 0 ${chartW} ${chartH}`}
                className="w-full h-auto overflow-visible font-mono"
              >
                {/* Horizontal Grid Lines */}
                {[0, 0.5, 1].map((ratio) => {
                  const y = padT + plotH - ratio * plotH;
                  const labelVal = (ratio * maxY).toFixed(maxY >= 100 ? 0 : 1);
                  return (
                    <g key={ratio}>
                      <line
                        x1={padL}
                        y1={y}
                        x2={padL + plotW}
                        y2={y}
                        stroke="var(--border-muted)"
                        strokeWidth={1}
                        strokeDasharray={ratio === 0 ? undefined : '3,3'}
                      />
                      <text
                        x={padL - 6}
                        y={y + 3}
                        textAnchor="end"
                        fontSize={9}
                        fill="var(--text-muted)"
                      >
                        {labelVal}
                      </text>
                    </g>
                  );
                })}

                {/* Y and X Axes */}
                <line
                  x1={padL}
                  y1={padT}
                  x2={padL}
                  y2={padT + plotH}
                  stroke="var(--border-strong)"
                  strokeWidth={1}
                />
                <line
                  x1={padL}
                  y1={padT + plotH}
                  x2={padL + plotW}
                  y2={padT + plotH}
                  stroke="var(--border-strong)"
                  strokeWidth={1}
                />

                {/* Rust DFA Line */}
                <polyline
                  fill="none"
                  stroke="#059669"
                  strokeWidth={2}
                  points={rustPolyline}
                />

                {/* JS Backtracking Line */}
                <polyline
                  fill="none"
                  stroke="#DC2626"
                  strokeWidth={2}
                  points={jsPolyline}
                />

                {/* Data Points & X-axis ticks */}
                {bench.points.map((pt, idx) => {
                  const jsPt = toCoords(idx, pt.jsMs);
                  const rustPt = toCoords(idx, pt.rustMs);
                  return (
                    <g key={pt.n}>
                      <text
                        x={jsPt.x}
                        y={padT + plotH + 14}
                        textAnchor="middle"
                        fontSize={9}
                        fill="var(--text-muted)"
                      >
                        n={pt.n}
                      </text>
                      <circle cx={rustPt.x} cy={rustPt.y} r={3} fill="#059669" />
                      <circle
                        cx={jsPt.x}
                        cy={jsPt.y}
                        r={pt.jsTimedOut ? 4 : 3}
                        fill={pt.jsTimedOut ? '#991B1B' : '#DC2626'}
                      />
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Telemetry Breakdown Table */}
            <table className="w-full border border-[var(--border-strong)] text-xs font-mono border-collapse">
              <thead>
                <tr className="bg-[var(--bg-subtle)] border-b border-[var(--border-strong)] text-[11px]">
                  <th className="py-1.5 px-2.5 text-left border-r border-[var(--border-strong)]">n (|w|)</th>
                  <th className="py-1.5 px-2.5 text-right border-r border-[var(--border-strong)]">JS REGEXP</th>
                  <th className="py-1.5 px-2.5 text-right">RUST DFA</th>
                </tr>
              </thead>
              <tbody>
                {bench.points.map((pt) => (
                  <tr
                    key={pt.n}
                    className={`border-b border-[var(--border-muted)] ${
                      pt.jsTimedOut ? 'bg-[#FEF2F2] dark:bg-[#450A0A]/40' : ''
                    }`}
                  >
                    <td className="py-1 px-2.5 border-r border-[var(--border-strong)] text-[var(--text-secondary)]">
                      {pt.n} ({pt.inputLen}c)
                    </td>
                    <td className="py-1 px-2.5 text-right border-r border-[var(--border-strong)] font-semibold">
                      {pt.jsTimedOut ? (
                        <span className="text-[#991B1B] dark:text-[#FCA5A5]">&gt; 1,200 ms [KILL]</span>
                      ) : (
                        `${pt.jsMs.toFixed(2)} ms`
                      )}
                    </td>
                    <td className="py-1 px-2.5 text-right font-semibold text-[#065F46] dark:text-[#6EE7B7]">
                      {pt.rustMs.toFixed(3)} ms
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>
    </section>
  );
};
