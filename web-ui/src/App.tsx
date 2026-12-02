import { useEffect, useMemo, useState } from 'react';
import { analyze_regex, run_dfa_matcher } from './wasm-pkg/redos_shield_core';
import type { AnalysisReport, MatcherBenchmarkResult } from './types/analyzer';
import { Header } from './components/Header';
import { RegexEditor } from './components/RegexEditor';
import { VulnerabilityCard } from './components/VulnerabilityCard';
import { ExploitBuilder } from './components/ExploitBuilder';
import { BenchmarkPanel } from './components/BenchmarkPanel';
import { AutomataGraph } from './components/AutomataGraph';

export function App() {
  const [pattern, setPattern] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('q') ?? '^(a+)+$';
  });

  const [repeatCount, setRepeatCount] = useState<number>(35);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('redos-shield-theme');
    return saved === 'dark' ? 'dark' : 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('redos-shield-theme', theme);
  }, [theme]);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (pattern) {
      url.searchParams.set('q', pattern);
    } else {
      url.searchParams.delete('q');
    }
    window.history.replaceState({}, '', url.toString());
  }, [pattern]);

  const report: AnalysisReport = useMemo(() => {
    return analyze_regex(pattern) as AnalysisReport;
  }, [pattern]);

  const handleRunDfaMatcher = (pat: string, input: string): MatcherBenchmarkResult => {
    return run_dfa_matcher(pat, input) as MatcherBenchmarkResult;
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col">
      <Header
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
      />

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 space-y-4">
          <RegexEditor
            pattern={pattern}
            onChange={setPattern}
            isValidSyntax={report.is_valid_syntax}
            errorMessage={report.error_message}
          />

          {report.is_valid_syntax && (
            <>
              <VulnerabilityCard report={report} />

              <ExploitBuilder
                pattern={pattern}
                report={report}
                repeatCount={repeatCount}
                onRepeatCountChange={setRepeatCount}
                onApplySanitized={(fixed) => setPattern(fixed)}
              />

              <BenchmarkPanel
                pattern={pattern}
                report={report}
                repeatCount={repeatCount}
                runDfaMatcher={handleRunDfaMatcher}
              />
            </>
          )}
        </div>

        <div className="lg:col-span-7">
          <AutomataGraph
            nfaNodes={report.nfa_nodes}
            nfaEdges={report.nfa_edges}
            dfaNodes={report.dfa_nodes}
            dfaEdges={report.dfa_edges}
            productNodes={report.product_nodes}
            productEdges={report.product_edges}
            theme={theme}
          />
        </div>
      </main>
    </div>
  );
}

export default App;
