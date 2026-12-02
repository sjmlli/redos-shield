import React from 'react';
import { UI_TEXT, type Lang } from '../i18n/translations';

export type AppTab = 'analyzer' | 'sandbox' | 'equivalence' | 'scanner';

interface HeaderProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  lang: Lang;
  onToggleLang: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  onSelectTab,
  theme,
  onToggleTheme,
  lang,
  onToggleLang,
}) => {
  const t = UI_TEXT[lang];
  const tabs: Array<{ id: AppTab; label: string }> = [
    { id: 'analyzer', label: t.tabAnalyzer },
    { id: 'sandbox', label: t.tabSandbox },
    { id: 'equivalence', label: t.tabEquivalence },
    { id: 'scanner', label: t.tabScanner },
  ];

  return (
    <header className="border-b border-[var(--border-strong)] bg-[var(--bg-surface)]">
      <div className="max-w-[1440px] mx-auto px-6 pt-3 pb-0 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-baseline gap-3" dir="ltr">
            <h1 className="text-base font-bold tracking-tight uppercase font-mono">
              REDOS-SHIELD
            </h1>
            <span className="text-xs font-mono text-[var(--text-muted)]">
              {t.subtitle}
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs font-mono">
            <button
              onClick={onToggleLang}
              className="border border-[var(--border-strong)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-inset)] text-[var(--text-primary)] px-2.5 py-1 transition-colors cursor-pointer"
            >
              {t.langLabel}
            </button>
            <button
              onClick={onToggleTheme}
              aria-label="Toggle color theme"
              className="border border-[var(--border-strong)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-inset)] text-[var(--text-primary)] px-2.5 py-1 transition-colors cursor-pointer"
            >
              {t.themeLabel}: {theme.toUpperCase()}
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
