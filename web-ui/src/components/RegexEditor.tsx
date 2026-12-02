import React from 'react';
import { CVE_PRESETS } from '../types/analyzer';

interface RegexEditorProps {
  pattern: string;
  onChange: (value: string) => void;
  isValidSyntax: boolean;
  errorMessage: string | null;
}

export const RegexEditor: React.FC<RegexEditorProps> = ({
  pattern,
  onChange,
  isValidSyntax,
  errorMessage,
}) => {
  return (
    <section className="bg-[var(--bg-surface)] border border-[var(--border-strong)]">
      <div className="border-b border-[var(--border-strong)] px-4 py-2 bg-[var(--bg-subtle)] flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[var(--text-primary)]">
          SEC. 01 — INPUT EXPRESSION
        </span>

        <select
          aria-label="Test Corpus Preset"
          className="bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--text-primary)] text-xs font-mono px-2.5 py-1 focus:outline-none cursor-pointer"
          value=""
          onChange={(e) => {
            const preset = CVE_PRESETS.find((p) => p.id === e.target.value);
            if (preset) onChange(preset.pattern);
          }}
        >
          <option value="" disabled>
            Select Benchmark / CVE Corpus...
          </option>
          {CVE_PRESETS.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {preset.name} [{preset.package}]
            </option>
          ))}
        </select>
      </div>

      <div className="p-4">
        <div className="flex items-center border border-[var(--border-strong)] bg-[var(--bg-inset)] focus-within:bg-[var(--bg-surface)]">
          <span className="px-3 py-2.5 text-sm font-mono text-[var(--text-muted)] border-r border-[var(--border-muted)] select-none">
            /
          </span>
          <input
            type="text"
            value={pattern}
            onChange={(e) => onChange(e.target.value)}
            placeholder="Enter regular expression..."
            spellCheck={false}
            className="w-full bg-transparent font-mono text-sm text-[var(--text-primary)] px-3 py-2.5 focus:outline-none"
          />
          <span className="px-3 py-2.5 text-sm font-mono text-[var(--text-muted)] border-l border-[var(--border-muted)] select-none">
            /
          </span>
        </div>

        {errorMessage && (
          <div
            className={`mt-3 border px-3 py-2 text-xs font-mono ${
              isValidSyntax
                ? 'border-[#D97706] bg-[#FFFBEB] dark:bg-[#451A03]/40 text-[#92400E] dark:text-[#FCD34D]'
                : 'border-[#DC2626] bg-[#FEF2F2] dark:bg-[#450A0A]/50 text-[#991B1B] dark:text-[#FCA5A5]'
            }`}
          >
            <strong>{isValidSyntax ? 'NOTICE:' : 'PARSE ERROR:'}</strong> {errorMessage}
          </div>
        )}
      </div>
    </section>
  );
};
