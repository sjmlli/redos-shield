import React from 'react';

interface RegexEditorProps {
  pattern: string;
  onChange: (value: string) => void;
  isValidSyntax: boolean;
  errorMessage: string | null;
  flags?: string;
  onToggleFlag?: (flag: string) => void;
}

const PRESET_CORPUS: Array<{ label: string; pattern: string }> = [
  { label: 'Exponential: Nested Quantifier ^(a+)+$', pattern: '^(a+)+$' },
  { label: 'Exponential: Overlapping Alternation ^(a|a)+$', pattern: '^(a|a)+$' },
  { label: 'Exponential: Email Validation ^([a-zA-Z0-9]+)*@gmail\\.com$', pattern: '^([a-zA-Z0-9]+)*@gmail\\.com$' },
  { label: 'Polynomial O(n²): Overlapping Whitespace ^\\s+|\\s+$', pattern: '^\\s+|\\s+$' },
  { label: 'Polynomial O(n³): Star Chain ^a*a*a*b$', pattern: '^a*a*a*b$' },
  { label: 'Safe (Mitigated): Possessive Quantifier ^(a++)+$', pattern: '^(a++)+$' },
  { label: 'Safe (Mitigated): Atomic Group ^(?>a+)+$', pattern: '^(?>a+)+$' },
  { label: 'Safe: Linear Hex Color ^#[0-9a-fA-F]{6}$', pattern: '^#[0-9a-fA-F]{6}$' },
];

export const RegexEditor: React.FC<RegexEditorProps> = ({
  pattern,
  onChange,
  isValidSyntax,
  errorMessage,
  flags = '',
  onToggleFlag,
}) => {
  return (
    <section className="bg-[var(--bg-surface)] border border-[var(--border-strong)]">
      <div className="border-b border-[var(--border-strong)] px-4 py-2 bg-[var(--bg-subtle)] flex items-center justify-between">
        <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[var(--text-primary)]">
          INPUT EXPRESSION
        </span>
        {pattern && (
          <button
            type="button"
            onClick={() => onChange('')}
            className="text-[10px] font-mono underline text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            CLEAR
          </button>
        )}
      </div>

      <div className="p-4 space-y-3">
        <select
          aria-label="Select Benchmark Corpus"
          value=""
          onChange={(e) => {
            if (e.target.value) onChange(e.target.value);
          }}
          className="w-full px-3 py-1.5 text-xs font-mono bg-[var(--bg-inset)] border border-[var(--border-strong)] text-[var(--text-primary)] focus:outline-none cursor-pointer"
        >
          <option value="" disabled>
            Select Benchmark / CVE Corpus...
          </option>
          {PRESET_CORPUS.map((item) => (
            <option key={item.pattern} value={item.pattern}>
              {item.label}
            </option>
          ))}
        </select>

        <div className="flex items-stretch border border-[var(--border-strong)] bg-[var(--bg-inset)] font-mono text-sm">
          <span className="px-3 py-2 text-[var(--text-muted)] select-none border-r border-[var(--border-strong)] bg-[var(--bg-subtle)]">
            /
          </span>
          <input
            type="text"
            value={pattern}
            onChange={(e) => onChange(e.target.value)}
            placeholder="Enter regular expression..."
            spellCheck={false}
            autoComplete="off"
            className="flex-1 min-w-0 px-3 py-2 bg-transparent text-[var(--text-primary)] focus:outline-none"
          />
          <span className="px-3 py-2 text-[var(--text-muted)] select-none border-l border-[var(--border-strong)] bg-[var(--bg-subtle)]">
            /{flags}
          </span>

          {onToggleFlag && (
            <div className="flex border-l border-[var(--border-strong)] bg-[var(--bg-subtle)]">
              {(['i', 'm', 's'] as const).map((fl) => {
                const active = flags.includes(fl);
                return (
                  <button
                    key={fl}
                    type="button"
                    onClick={() => onToggleFlag(fl)}
                    title={
                      fl === 'i'
                        ? 'Case-insensitive (i)'
                        : fl === 'm'
                        ? 'Multiline ^ and $ (m)'
                        : 'DotAll: . matches newline (s)'
                    }
                    className={`px-2 py-2 text-xs font-mono border-l first:border-l-0 border-[var(--border-muted)] cursor-pointer ${
                      active
                        ? 'bg-[var(--accent-inv-bg)] text-[var(--accent-inv-fg)] font-bold'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {fl}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {!isValidSyntax && errorMessage && (
          <div className="p-2.5 border border-[#DC2626] bg-[#FEF2F2] dark:bg-[#7F1D1D]/40 text-[#991B1B] dark:text-[#FCA5A5] font-mono text-xs">
            SYNTAX ERROR: {errorMessage}
          </div>
        )}
      </div>
    </section>
  );
};
