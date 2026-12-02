import React from 'react';

interface HeaderProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenScanner: () => void;
}

export const Header: React.FC<HeaderProps> = ({ theme, onToggleTheme, onOpenScanner }) => {
  return (
    <header className="border-b border-[var(--border-strong)] bg-[var(--bg-surface)]">
      <div className="max-w-[1440px] mx-auto px-6 py-3 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <h1 className="text-base font-bold tracking-tight uppercase font-mono">
            REDOS-SHIELD
          </h1>
          <span className="text-xs font-mono text-[var(--text-muted)]">
            STATIC AUTOMATA AMBIGUITY ANALYZER &amp; DFA COMPILER
          </span>
        </div>

        <div className="flex items-center gap-3 text-xs font-mono">
          <span className="hidden xl:inline text-[var(--text-muted)]">
            MODEL: M<sup>2</sup> PRODUCT / TARJAN SCC
          </span>
          <span className="hidden md:inline text-[var(--border-strong)]">|</span>

          <button
            onClick={onOpenScanner}
            className="border border-[var(--border-strong)] bg-[var(--accent-inv-bg)] text-[var(--accent-inv-fg)] px-3 py-1 font-semibold hover:opacity-90 transition-opacity cursor-pointer"
          >
            BATCH SCAN CODE
          </button>

          <button
            onClick={onToggleTheme}
            aria-label="Toggle color theme"
            className="border border-[var(--border-strong)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-inset)] text-[var(--text-primary)] px-2.5 py-1 transition-colors cursor-pointer"
          >
            THEME: {theme.toUpperCase()} [SWITCH TO {theme === 'light' ? 'DARK' : 'LIGHT'}]
          </button>
        </div>
      </div>
    </header>
  );
};
