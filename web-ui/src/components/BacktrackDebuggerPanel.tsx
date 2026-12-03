import React, { useEffect, useMemo, useState } from 'react';
import { simulate_nfa_backtracking } from '../wasm-pkg/redos_shield_core';
import type { AnalysisReport, BacktrackSimulationResult, BacktrackStep } from '../types/analyzer';

interface BacktrackDebuggerPanelProps {
  pattern: string;
  report: AnalysisReport;
  externalDeactivate?: boolean;
  onActiveStepChange: (step: BacktrackStep | null) => void;
}

export const BacktrackDebuggerPanel: React.FC<BacktrackDebuggerPanelProps> = ({
  pattern,
  report,
  externalDeactivate,
  onActiveStepChange,
}) => {
  const defaultProbe = useMemo(() => {
    if (report.risk_level === 'Safe') return 'aaaaa';
    const compact = `${report.exploit_prefix}${report.exploit_pump.repeat(6)}${report.exploit_suffix}`;
    return compact.slice(0, 26);
  }, [report]);

  const [probeInput, setProbeInput] = useState<string>(defaultProbe);
  const [stepIdx, setStepIdx] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1.0);
  const [debuggerActive, setDebuggerActive] = useState<boolean>(false);

  useEffect(() => {
    setProbeInput(defaultProbe);
    setStepIdx(0);
    setIsPlaying(false);
  }, [defaultProbe]);

  const simulation: BacktrackSimulationResult = useMemo(() => {
    return simulate_nfa_backtracking(pattern, probeInput, 2500) as BacktrackSimulationResult;
  }, [pattern, probeInput]);

  useEffect(() => {
    if (!isPlaying || !debuggerActive || simulation.trace.length === 0) return;
    const rawDelay = Math.round(300 / playbackSpeed);
    const delayMs = Math.max(40, rawDelay);
    const stride = rawDelay < 40 ? Math.max(1, Math.round(40 / rawDelay)) : 1;

    const timer = window.setInterval(() => {
      setStepIdx((prev) => {
        if (prev + stride >= simulation.trace.length) {
          setIsPlaying(false);
          return simulation.trace.length - 1;
        }
        return prev + stride;
      });
    }, delayMs);
    return () => window.clearInterval(timer);
  }, [isPlaying, debuggerActive, simulation.trace.length, playbackSpeed]);

  const currentStep =
    debuggerActive && simulation.trace.length > 0
      ? simulation.trace[Math.min(stepIdx, simulation.trace.length - 1)]
      : null;

  useEffect(() => {
    if (externalDeactivate && debuggerActive) {
      setDebuggerActive(false);
      setIsPlaying(false);
    }
  }, [externalDeactivate, debuggerActive]);

  useEffect(() => {
    if (debuggerActive) {
      onActiveStepChange(currentStep);
    }
  }, [debuggerActive, currentStep]);

  useEffect(() => {
    if (!debuggerActive || simulation.trace.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        setStepIdx((prev) => (prev + 1 >= simulation.trace.length ? 0 : prev));
        setIsPlaying((p) => !p);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setIsPlaying(false);
        setStepIdx((s) => Math.min(simulation.trace.length - 1, s + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setIsPlaying(false);
        setStepIdx((s) => Math.max(0, s - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [debuggerActive, simulation.trace.length]);

  const chars = Array.from(probeInput);

  return (
    <section className="bg-[var(--bg-surface)] border border-[var(--border-strong)]">
      <div className="border-b border-[var(--border-strong)] px-4 py-2 bg-[var(--bg-subtle)] flex items-center justify-between gap-2">
        <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[var(--text-primary)]">
          BACKTRACKING VM STEP DEBUGGER
        </span>

        <button
          onClick={() => {
            const next = !debuggerActive;
            setDebuggerActive(next);
            if (!next) {
              setIsPlaying(false);
              onActiveStepChange(null);
            }
          }}
          className={`text-xs font-mono px-2.5 py-0.5 border border-[var(--border-strong)] transition-colors cursor-pointer ${
            debuggerActive
              ? 'bg-[#D97706] text-white font-semibold border-[#D97706]'
              : 'bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-inset)]'
          }`}
        >
          {debuggerActive ? 'DEBUGGER ACTIVE [NFA]' : 'INSPECT STEPS'}
        </button>
      </div>

      <div className="p-4 space-y-3">
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={probeInput}
            onChange={(e) => {
              setProbeInput(e.target.value);
              setStepIdx(0);
              setIsPlaying(false);
            }}
            spellCheck={false}
            className="flex-1 font-mono text-xs bg-[var(--bg-inset)] text-[var(--text-primary)] border border-[var(--border-strong)] px-2.5 py-1.5 focus:outline-none"
          />
          <button
            onClick={() => {
              setProbeInput(defaultProbe);
              setStepIdx(0);
            }}
            className="text-[11px] font-mono px-2.5 py-1.5 border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-inset)] cursor-pointer"
          >
            Reset Probe
          </button>
        </div>

        {/* Metrics Summary */}
        <div className="grid grid-cols-3 border border-[var(--border-strong)] bg-[var(--bg-inset)] text-center font-mono">
          <div className="p-2 border-r border-[var(--border-muted)]">
            <div className="text-[10px] text-[var(--text-muted)] uppercase">VM Steps</div>
            <div className="text-xs font-bold text-[var(--text-primary)] mt-0.5">
              {simulation.total_steps.toLocaleString()}
              {simulation.truncated ? '+' : ''}
            </div>
          </div>
          <div className="p-2 border-r border-[var(--border-muted)]">
            <div className="text-[10px] text-[var(--text-muted)] uppercase">Backtracks</div>
            <div className="text-xs font-bold text-[#991B1B] dark:text-[#FCA5A5] mt-0.5">
              {simulation.backtrack_count.toLocaleString()}
            </div>
          </div>
          <div className="p-2">
            <div className="text-[10px] text-[var(--text-muted)] uppercase">DFA Steps O(n)</div>
            <div className="text-xs font-bold text-[#065F46] dark:text-[#6EE7B7] mt-0.5">
              {Math.max(1, chars.length)}
            </div>
          </div>
        </div>

        {/* Interactive Step Controls */}
        {simulation.trace.length > 0 && (
          <div className="space-y-2.5 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center border border-[var(--border-strong)] bg-[var(--bg-surface)] font-mono text-xs">
                <button
                  onClick={() => {
                    setDebuggerActive(true);
                    setIsPlaying(false);
                    setStepIdx((s) => Math.max(0, s - 1));
                  }}
                  className="px-2.5 py-1 hover:bg-[var(--bg-inset)] cursor-pointer"
                >
                  ◀ PREV
                </button>
                <button
                  onClick={() => {
                    setDebuggerActive(true);
                    if (stepIdx + 1 >= simulation.trace.length) setStepIdx(0);
                    setIsPlaying((p) => !p);
                  }}
                  className="px-3 py-1 border-x border-[var(--border-strong)] bg-[var(--accent-inv-bg)] text-[var(--accent-inv-fg)] font-semibold cursor-pointer"
                >
                  {isPlaying ? 'PAUSE' : 'PLAY'}
                </button>
                <button
                  onClick={() => {
                    setDebuggerActive(true);
                    setIsPlaying(false);
                    setStepIdx((s) => Math.min(simulation.trace.length - 1, s + 1));
                  }}
                  className="px-2.5 py-1 hover:bg-[var(--bg-inset)] cursor-pointer"
                >
                  NEXT ▶
                </button>
              </div>

              {/* Direct Step Jump Input */}
              <div className="flex items-center gap-1 px-2 py-0.5 border border-[#2563EB] bg-[#EFF6FF] dark:bg-[#1E3A8A]/40 text-[#1D4ED8] dark:text-[#93C5FD] font-mono text-[11px] font-bold">
                <span>Step</span>
                <input
                  type="number"
                  min={1}
                  max={simulation.trace.length}
                  value={Math.min(stepIdx + 1, simulation.trace.length)}
                  onChange={(e) => {
                    const raw = parseInt(e.target.value, 10);
                    if (!Number.isNaN(raw)) {
                      const clamped = Math.max(1, Math.min(simulation.trace.length, raw));
                      setDebuggerActive(true);
                      setIsPlaying(false);
                      setStepIdx(clamped - 1);
                    }
                  }}
                  aria-label="Jump to VM step"
                  className="w-14 px-1 py-0 text-center bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)] focus:outline-none"
                />
                <span>/ {simulation.trace.length}</span>
              </div>
            </div>

            {/* Smooth Speed Slider (0.1x to 10.0x) */}
            <div className="flex items-center gap-2.5 px-2.5 py-1.5 border border-[var(--border-muted)] bg-[var(--bg-inset)] font-mono text-[11px]">
              <span className="text-[var(--text-muted)] uppercase whitespace-nowrap">Speed:</span>
              <input
                type="range"
                min={0.1}
                max={10}
                step={0.1}
                value={playbackSpeed}
                onChange={(e) => setPlaybackSpeed(parseFloat(e.target.value))}
                aria-label="Playback speed multiplier"
                className="flex-1 accent-[var(--text-primary)] cursor-pointer"
              />
              <span className="w-11 text-right font-bold text-[var(--text-primary)]">
                {playbackSpeed.toFixed(1)}x
              </span>
            </div>

            {/* Timeline Scrubber */}
            <input
              type="range"
              min={0}
              max={Math.max(0, simulation.trace.length - 1)}
              value={stepIdx}
              onChange={(e) => {
                setDebuggerActive(true);
                setIsPlaying(false);
                setStepIdx(Number(e.target.value));
              }}
              className="w-full accent-[var(--text-primary)] cursor-pointer"
            />

            {/* Character Cursor Tape */}
            <div className="border border-[var(--border-strong)] bg-[var(--bg-inset)] p-2.5 space-y-2">
              <div className="flex flex-wrap gap-1 font-mono text-xs">
                {chars.map((ch, idx) => {
                  const isCursor = currentStep && currentStep.char_index === idx;
                  const isConsumed = currentStep && idx < currentStep.char_index;
                  return (
                    <span
                      key={idx}
                      className={`px-1.5 py-0.5 border ${
                        isCursor
                          ? 'bg-[#D97706] text-white border-[#D97706] font-bold'
                          : isConsumed
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-strong)]'
                          : 'text-[var(--text-muted)] border-[var(--border-muted)]'
                      }`}
                    >
                      {ch}
                    </span>
                  );
                })}
                <span
                  className={`px-1.5 py-0.5 border text-[10px] ${
                    currentStep && currentStep.char_index === chars.length
                      ? 'bg-[#D97706] text-white border-[#D97706] font-bold'
                      : 'text-[var(--text-muted)] border-[var(--border-muted)]'
                  }`}
                >
                  EOF
                </span>
              </div>

              {currentStep && (
                <div className="flex items-center justify-between text-[11px] font-mono pt-1 border-t border-[var(--border-muted)]">
                  <span>
                    NFA State: <strong>q{currentStep.state_id}</strong> | Depth:{' '}
                    <strong>{currentStep.stack_depth}</strong>
                  </span>
                  <span
                    className={`px-1.5 py-0.5 font-bold ${
                      currentStep.action === 'BACKTRACK'
                        ? 'text-[#991B1B] dark:text-[#FCA5A5] bg-[#FEF2F2] dark:bg-[#7F1D1D]/40'
                        : currentStep.action === 'ACCEPT'
                        ? 'text-[#065F46] dark:text-[#6EE7B7] bg-[#ECFDF5] dark:bg-[#064E3B]/40'
                        : 'text-[#92400E] dark:text-[#FCD34D] bg-[#FFFBEB] dark:bg-[#78350F]/40'
                    }`}
                  >
                    {currentStep.action}
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
