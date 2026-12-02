import React from 'react';

export type AppTab = 'analyzer' | 'sandbox' | 'equivalence' | 'scanner';

interface HeaderProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  onSelectTab,
  theme,
  onToggleTheme,
}) => {
  const tabs: Array<{ id: AppTab; label: string }> = [
    { id: 'analyzer', label: '01. ANALYZER & GRAPH' },
    { id: 'sandbox', label: '02. SANDBOX & DEBUGGER' },
    { id: 'equivalence', label: '03. EQUIVALENCE DIFF' },
    { id: 'scanner', label: '04. CODEBASE SCANNER & CLI' },
  ];

  return (
    <header className="border-b border-[var(--border-strong)] bg-[var(--bg-surface)]">
      <div className="max-w-[1440px] mx-auto px-6 pt-3 pb-0 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-baseline gap-3">
            <h1 className="text-base font-bold tracking-tight uppercase font-mono">
              REDOS-SHIELD
            </h1>
            <span className="text-xs font-mono text-[var(--text-muted)]">
              STATIC AUTOMATA AMBIGUITY ANALYZER &amp; DFA COMPILER
            </span>
          </div>

          <div className="flex items-center gap-3 text-xs font-mono">
            <span className="hidden lg:inline text-[var(--text-muted)]">
              ENGINE: RUST WASM32 / TARJAN SCC
            </span>
            <button
              onClick={onToggleTheme}
              aria-label="Toggle color theme"
              className="border border-[var(--border-strong)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-inset)] text-[var(--text-primary)] px-2.5 py-1 transition-colors cursor-pointer"
            >
              THEME: {theme.toUpperCase()}
            </button>
          </div>
        </div>

        <nav className="flex flex-wrap gap-1 -mb-px">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => onSelectTab(tab.id)}
                className={`px-4 py-2 text-xs font-mono border-t border-x transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--bg-canvas)] text-[var(--text-primary)] font-bold border-[var(--border-strong)] border-b-[var(--bg-canvas)]'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-muted)] border-transparent hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
};
