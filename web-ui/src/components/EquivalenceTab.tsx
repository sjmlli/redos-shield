import React, { useMemo, useState } from 'react';
import { analyze_regex, check_regex_equivalence } from '../wasm-pkg/redos_shield_core';
import type { AnalysisReport, EquivalenceResult } from '../types/analyzer';

interface EquivalenceTabProps {
  initialPattern: string;
  sanitizedPattern: string | null;
  onLoadIntoAnalyzer: (pat: string) => void;
}

const PRESET_PAIRS = [
  { label: 'Vulnerable vs. Sanitized Email', r1: '^([a-zA-Z0-9]+)*@gmail\\.com$', r2: '^[0-9A-Za-z]*@gmail\\.com$' },
  { label: 'Nested Plus vs. Single Plus (Equivalent)', r1: '^(a+)+$', r2: '^a+$' },
  { label: 'Plus vs. Star (Inequivalent — Empty String)', r1: '^a+$', r2: '^a*$' },
  { label: 'Overlapping Alternation vs. Simplified', r1: '^(a|a)+b$', r2: '^a+b$' },
];

export const EquivalenceTab: React.FC<EquivalenceTabProps> = ({
  initialPattern,
  sanitizedPattern,
  onLoadIntoAnalyzer,
}) => {
  const [pattern1, setPattern1] = useState<string>(initialPattern);
  const [pattern2, setPattern2] = useState<string>(sanitizedPattern ?? '^a+$');

  const rep1: AnalysisReport = useMemo(() => analyze_regex(pattern1) as AnalysisReport, [pattern1]);
  const rep2: AnalysisReport = useMemo(() => analyze_regex(pattern2) as AnalysisReport, [pattern2]);

  const result: EquivalenceResult = useMemo(() => {
    return check_regex_equivalence(pattern1, pattern2) as EquivalenceResult;
  }, [pattern1, pattern2]);

  return (
    <div className="max-w-[1440px] w-full mx-auto px-6 py-6 space-y-6">
      <div className="bg-[var(--bg-surface)] border border-[var(--border-strong)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-muted)] pb-3">
          <div>
            <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-primary)]">
              FORMAL LANGUAGE EQUIVALENCE CHECKER — L(R₁) ≟ L(R₂)
            </h2>
            <p className="text-xs font-mono text-[var(--text-muted)] mt-1">
              Compiles both regular expressions into minimized DFAs and runs synchronous product BFS to prove equivalence or find the shortest distinguishing counterexample.
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {PRESET_PAIRS.map((p) => (
              <button
                key={p.label}
                onClick={() => {
                  setPattern1(p.r1);
                  setPattern2(p.r2);
                }}
                className="text-[11px] font-mono px-2.5 py-1 border border-[var(--border-strong)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-inset)] cursor-pointer"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="font-bold">EXPRESSION R₁ (ORIGINAL)</span>
              <button
                onClick={() => onLoadIntoAnalyzer(pattern1)}
                className="underline text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                Open in Analyzer →
              </button>
            </div>
            <input
              type="text"
              value={pattern1}
              onChange={(e) => setPattern1(e.target.value)}
              spellCheck={false}
              className="w-full font-mono text-sm bg-[var(--bg-inset)] text-[var(--text-primary)] border border-[var(--border-strong)] px-3 py-2.5 focus:outline-none"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="font-bold">EXPRESSION R₂ (REWRITE / CANDIDATE)</span>
              <button
                onClick={() => onLoadIntoAnalyzer(pattern2)}
                className="underline text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                Open in Analyzer →
              </button>
            </div>
            <input
              type="text"
              value={pattern2}
              onChange={(e) => setPattern2(e.target.value)}
              spellCheck={false}
              className="w-full font-mono text-sm bg-[var(--bg-inset)] text-[var(--text-primary)] border border-[var(--border-strong)] px-3 py-2.5 focus:outline-none"
            />
          </div>
        </div>

        {/* Verdict Box */}
        {result.error ? (
          <div className="border border-[#DC2626] bg-[#FEF2F2] dark:bg-[#7F1D1D]/40 p-4 font-mono text-xs text-[#991B1B] dark:text-[#FCA5A5]">
            {result.error}
          </div>
        ) : result.are_equivalent ? (
          <div className="border border-[#059669] bg-[#ECFDF5] dark:bg-[#064E3B]/40 p-5 space-y-2 font-mono">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-[#065F46] dark:text-[#6EE7B7]">
                ✓ MATHEMATICALLY EQUIVALENT — L(R₁) = L(R₂)
              </span>
              <span className="text-xs text-[#065F46] dark:text-[#6EE7B7]">
                DFA₁: {result.dfa1_states} states | DFA₂: {result.dfa2_states} states
              </span>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Both regular expressions accept the exact same set of strings over ASCII. Safe to replace R₁ with R₂ without semantic regression.
            </p>
          </div>
        ) : (
          <div className="border border-[#DC2626] bg-[#FEF2F2] dark:bg-[#7F1D1D]/40 p-5 space-y-3 font-mono">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-[#991B1B] dark:text-[#FCA5A5]">
                ✗ NOT EQUIVALENT — L(R₁) ≠ L(R₂)
              </span>
              <span className="text-xs text-[#991B1B] dark:text-[#FCA5A5]">
                DFA₁: {result.dfa1_states} states | DFA₂: {result.dfa2_states} states
              </span>
            </div>

            <div className="bg-[var(--bg-surface)] border border-[var(--border-strong)] p-3 space-y-2">
              <div className="text-[11px] uppercase text-[var(--text-muted)]">
                Shortest Distinguishing Counterexample Witness:
              </div>
              <div className="text-sm font-bold text-[var(--text-primary)]">
                {result.counterexample === '' ? '<EMPTY STRING ε>' : JSON.stringify(result.counterexample)}
              </div>
              <div className="flex flex-wrap gap-4 text-xs pt-1">
                <span>
                  Matches R₁:{' '}
                  <strong className={result.matches_first ? 'text-[#059669]' : 'text-[#DC2626]'}>
                    {result.matches_first ? 'TRUE (ACCEPT)' : 'FALSE (REJECT)'}
                  </strong>
                </span>
                <span>
                  Matches R₂:{' '}
                  <strong className={result.matches_second ? 'text-[#059669]' : 'text-[#DC2626]'}>
                    {result.matches_second ? 'TRUE (ACCEPT)' : 'FALSE (REJECT)'}
                  </strong>
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    
      {rep1.is_valid_syntax && rep2.is_valid_syntax && (
        <section className="bg-[var(--bg-surface)] border border-[var(--border-strong)] p-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              { label: 'R₁ AUTOMATON PROFILE', rep: rep1 },
              { label: 'R₂ AUTOMATON PROFILE', rep: rep2 },
            ].map((item, i) => (
              <div
                key={i}
                className="border border-[var(--border-strong)] bg-[var(--bg-inset)] p-3 font-mono text-xs space-y-2"
              >
                <div className="flex items-center justify-between border-b border-[var(--border-muted)] pb-1.5">
                  <span className="font-bold">{item.label}</span>
                  <span
                    className={
                      item.rep.risk_level === 'Safe'
                        ? 'text-[#059669] dark:text-[#6EE7B7] font-bold'
                        : 'text-[#DC2626] dark:text-[#FCA5A5] font-bold'
                    }
                  >
                    {item.rep.complexity_notation}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center pt-1">
                  <div className="p-1.5 bg-[var(--bg-surface)] border border-[var(--border-muted)]">
                    <div className="text-[10px] text-[var(--text-muted)]">NFA STATES</div>
                    <div className="font-bold">{item.rep.nfa_nodes.length}</div>
                  </div>
                  <div className="p-1.5 bg-[var(--bg-surface)] border border-[var(--border-muted)]">
                    <div className="text-[10px] text-[var(--text-muted)]">M² STATES</div>
                    <div className="font-bold">{item.rep.product_nodes.length}</div>
                  </div>
                  <div className="p-1.5 bg-[var(--bg-surface)] border border-[var(--border-muted)]">
                    <div className="text-[10px] text-[var(--text-muted)]">MIN DFA</div>
                    <div className="font-bold">{item.rep.dfa_nodes.length}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

    </div>
  );
};
