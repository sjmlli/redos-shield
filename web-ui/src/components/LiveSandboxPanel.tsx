import React from 'react';
import type { DfaTraceResult } from '../types/analyzer';

interface LiveSandboxPanelProps {
  testInput: string;
  onTestInputChange: (val: string) => void;
  trace: DfaTraceResult | null;
  isActive: boolean;
  onToggleActive: (active: boolean) => void;
  exploitSample?: string;
}

export const LiveSandboxPanel: React.FC<LiveSandboxPanelProps> = ({
  testInput,
  onTestInputChange,
  trace,
  isActive,
  onToggleActive,
  exploitSample,
}) => {
  return (
    <section className="bg-[var(--bg-surface)] border border-[var(--border-strong)]">
      <div className="border-b border-[var(--border-strong)] px-4 py-2 bg-[var(--bg-subtle)] flex items-center justify-between gap-2">
        <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[var(--text-primary)]">
          SEC. 06 — LIVE DFA SANDBOX &amp; PATH HIGHLIGHTER
        </span>

        <button
          onClick={() => onToggleActive(!isActive)}
          className={`text-xs font-mono px-2.5 py-0.5 border border-[var(--border-strong)] transition-colors cursor-pointer ${
            isActive
              ? 'bg-[#059669] text-white font-semibold border-[#059669]'
              : 'bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-inset)]'
          }`}
        >
          {isActive ? 'TRACE ACTIVE [DFA]' : 'ENABLE TRACE'}
        </button>
      </div>

      <div className="p-4 space-y-3">
        <div className="flex items-center justify-between text-xs font-mono text-[var(--text-muted)]">
          <span>Type any test string to highlight visited DFA states &amp; transitions live:</span>
          {exploitSample && (
            <button
              onClick={() => {
                onTestInputChange(exploitSample);
                onToggleActive(true);
              }}
              className="text-[11px] font-mono underline hover:text-[var(--text-primary)] cursor-pointer"
            >
              Load Witness String
            </button>
          )}
        </div>

        <input
          type="text"
          value={testInput}
          onChange={(e) => {
            onTestInputChange(e.target.value);
            if (!isActive) onToggleActive(true);
          }}
          placeholder="Enter test string (e.g., user@gmail.com or aaa!)..."
          spellCheck={false}
          className="w-full font-mono text-xs bg-[var(--bg-inset)] text-[var(--text-primary)] border border-[var(--border-strong)] px-3 py-2 focus:outline-none"
        />

        {isActive && trace && (
          <div className="border border-[var(--border-strong)] bg-[var(--bg-inset)] p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
            <div className="flex items-center gap-2">
              <span
                className={`px-2 py-0.5 font-bold border ${
                  trace.matched
                    ? 'bg-[#ECFDF5] dark:bg-[#064E3B]/50 text-[#065F46] dark:text-[#6EE7B7] border-[#059669]'
                    : 'bg-[#FEF2F2] dark:bg-[#7F1D1D]/50 text-[#991B1B] dark:text-[#FCA5A5] border-[#DC2626]'
                }`}
              >
                {trace.matched ? 'ACCEPTED (MATCH)' : 'REJECTED (NO MATCH)'}
              </span>
              <span className="text-[var(--text-secondary)]">
                Consumed: <strong>{trace.consumed_chars}</strong> / {testInput.length} chars
              </span>
            </div>

            {trace.final_state !== null && (
              <span className="text-[11px] text-[var(--text-muted)]">
                Halted at State: <strong className="text-[var(--text-primary)]">S{trace.final_state}</strong>
              </span>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
