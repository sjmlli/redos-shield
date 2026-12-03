import React, { useState } from 'react';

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
  const [copiedUrl, setCopiedUrl] = useState(false);
  const tabs: Array<{ id: AppTab; label: string }> = [
    { id: 'analyzer', label: 'Analyzer' },
    { id: 'sandbox', label: 'Sandbox & Debugger' },
    { id: 'equivalence', label: 'Equivalence Diff' },
    { id: 'scanner', label: 'Codebase Scanner' },
  ];

  return (
    <header className="border-b border-[var(--border-strong)] bg-[var(--bg-surface)]">
      <div className="max-w-[1440px] mx-auto px-6 pt-3 pb-0 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <h1 className="text-base font-bold tracking-tight uppercase font-mono">
              REDOS-SHIELD
            </h1>
            <span className="text-[10px] font-mono px-1.5 py-0.5 border border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--text-muted)]">
              v1.0
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                navigator.clipboard.writeText(window.location.href);
                setCopiedUrl(true);
                setTimeout(() => setCopiedUrl(false), 1800);
              }}
              className="text-xs font-mono border border-[var(--border-strong)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-inset)] text-[var(--text-primary)] px-2.5 py-1 transition-colors cursor-pointer"
            >
              {copiedUrl ? 'COPIED!' : 'SHARE URL'}
            </button>
            <button
              onClick={onToggleTheme}
            aria-label="Toggle color theme"
            className="text-xs font-mono border border-[var(--border-strong)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-inset)] text-[var(--text-primary)] px-2.5 py-1 transition-colors cursor-pointer"
          >
            {theme === 'dark' ? 'LIGHT MODE' : 'DARK MODE'}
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
