import React from 'react';

interface HeaderProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

export const Header: React.FC<HeaderProps> = ({ theme, onToggleTheme }) => {
  return (
    <header className="border-b border-[var(--border-strong)] bg-[var(--bg-surface)]">
      <div className="max-w-[1440px] mx-auto px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-baseline gap-4">
          <h1 className="text-lg font-bold tracking-tight uppercase text-[var(--text-primary)]">
            ReDoS-Shield
          </h1>
          <span className="text-xs font-mono text-[var(--text-muted)]">
            STATIC AUTOMATA AMBIGUITY ANALYZER &amp; DFA COMPILER
          </span>
        </div>

        <div className="flex items-center gap-4 text-xs font-mono text-[var(--text-secondary)]">
          <span className="hidden md:inline">
            MODEL: M<sup>2</sup> PRODUCT / TARJAN SCC
          </span>
          <span className="hidden md:inline text-[var(--border-strong)]">|</span>
          <span className="hidden sm:inline">RUNTIME: RUST WASM32</span>
          <button
            onClick={onToggleTheme}
            className="border border-[var(--border-strong)] bg-[var(--bg-subtle)] hover:bg-[var(--accent-inv-bg)] hover:text-[var(--accent-inv-fg)] text-[var(--text-primary)] px-2.5 py-1 text-[11px] font-mono font-semibold uppercase transition-colors cursor-pointer"
          >
            THEME: {theme === 'light' ? 'LIGHT [SWITCH TO DARK]' : 'DARK [SWITCH TO LIGHT]'}
          </button>
        </div>
      </div>
    </header>
  );
};
