import React from 'react';
import type { AnalysisReport } from '../types/analyzer';

interface EngineMatrixCardProps {
  pattern: string;
  report: AnalysisReport;
}

export const EngineMatrixCard: React.FC<EngineMatrixCardProps> = ({ pattern, report }) => {
  const isVuln = report.risk_level !== 'Safe';
  const usesAtomicOrPossessive = pattern.includes('(?>') || pattern.includes('++') || pattern.includes('*+') || pattern.includes('?+');
  const usesBackrefOrLookaround = /\\[1-9]|\(\?[=!<]/.test(pattern);

  const engines = [
    {
      name: 'JavaScript (V8 / Node.js)',
      algo: 'Backtracking VM',
      status: usesAtomicOrPossessive ? 'UNSUPPORTED' : isVuln ? 'VULNERABLE' : 'SAFE',
      note: usesAtomicOrPossessive
        ? 'JS RegExp lacks atomic groups / possessive quantifiers'
        : isVuln
        ? `Blocks event loop in ${report.complexity_notation}`
        : 'Linear execution on this pattern',
    },
    {
      name: 'Python (stdlib re)',
      algo: 'Backtracking VM',
      status: isVuln ? 'VULNERABLE' : 'SAFE',
      note: isVuln ? `Susceptible to ${report.complexity_notation} DoS` : 'Safe (supports atomic groups in 3.11+)',
    },
    {
      name: 'PCRE2 / PHP / Java',
      algo: 'Backtracking + Memo',
      status: isVuln ? 'VULNERABLE' : 'SAFE',
      note: isVuln ? 'Vulnerable unless atomic (?>...) is used' : 'Safe execution',
    },
    {
      name: 'Rust (regex crate)',
      algo: 'Thompson NFA / Lazy DFA',
      status: usesBackrefOrLookaround ? 'UNSUPPORTED' : 'GUARANTEED O(n)',
      note: usesBackrefOrLookaround
        ? 'Backreferences/lookarounds disallowed by design'
        : 'Immune to ReDoS; guaranteed linear time',
    },
    {
      name: 'Go (regexp / RE2)',
      algo: 'NFA / DFA Simulation',
      status: usesBackrefOrLookaround || usesAtomicOrPossessive ? 'UNSUPPORTED' : 'GUARANTEED O(n)',
      note: usesBackrefOrLookaround || usesAtomicOrPossessive
        ? 'Strict regular syntax only (no atomic/lookaround)'
        : 'Immune to ReDoS; guaranteed O(n) time',
    },
  ];

  return (
    <section className="bg-[var(--bg-surface)] border border-[var(--border-strong)]">
      <div className="border-b border-[var(--border-strong)] px-4 py-2 bg-[var(--bg-subtle)] flex items-center justify-between">
        <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[var(--text-primary)]">
          RUNTIME ENGINE COMPATIBILITY &amp; RISK MATRIX
        </span>
        <span className="text-[10px] font-mono text-[var(--text-muted)]">CROSS-RUNTIME</span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse font-mono text-xs">
          <thead>
            <tr className="border-b border-[var(--border-strong)] bg-[var(--bg-inset)] text-[10px] text-[var(--text-muted)] uppercase">
              <th className="py-2 px-3">Runtime Engine</th>
              <th className="py-2 px-3">Status</th>
              <th className="py-2 px-3">Behavior &amp; Mitigation</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-muted)]">
            {engines.map((eng) => {
              const isBad = eng.status === 'VULNERABLE';
              const isWarn = eng.status === 'UNSUPPORTED';
              return (
                <tr key={eng.name}>
                  <td className="py-2 px-3">
                    <div className="font-semibold text-[var(--text-primary)]">{eng.name}</div>
                    <div className="text-[10px] text-[var(--text-muted)]">{eng.algo}</div>
                  </td>
                  <td className="py-2 px-3 whitespace-nowrap">
                    <span
                      className={`px-1.5 py-0.5 text-[10px] font-bold border ${
                        isBad
                          ? 'bg-[#FEF2F2] dark:bg-[#7F1D1D]/50 text-[#991B1B] dark:text-[#FCA5A5] border-[#DC2626]'
                          : isWarn
                          ? 'bg-[#FFFBEB] dark:bg-[#78350F]/50 text-[#92400E] dark:text-[#FCD34D] border-[#D97706]'
                          : 'bg-[#ECFDF5] dark:bg-[#064E3B]/50 text-[#065F46] dark:text-[#6EE7B7] border-[#059669]'
                      }`}
                    >
                      {eng.status}
                    </span>
                  </td>
                  <td className="py-2 px-3 text-[11px] text-[var(--text-secondary)]">{eng.note}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};
