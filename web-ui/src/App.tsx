import { useEffect, useMemo, useState } from 'react';
import { analyze_regex, run_dfa_matcher, trace_dfa_execution } from './wasm-pkg/redos_shield_core';
import type {
  AnalysisReport,
  BacktrackStep,
  DfaTraceResult,
  MatcherBenchmarkResult,
} from './types/analyzer';
import { Header } from './components/Header';
import { RegexEditor } from './components/RegexEditor';
import { VulnerabilityCard } from './components/VulnerabilityCard';
import { ExploitBuilder } from './components/ExploitBuilder';
import { BenchmarkPanel } from './components/BenchmarkPanel';
import { LiveSandboxPanel } from './components/LiveSandboxPanel';
import { BacktrackDebuggerPanel } from './components/BacktrackDebuggerPanel';
import { BatchScannerModal } from './components/BatchScannerModal';
import { AutomataGraph } from './components/AutomataGraph';

export function App() {
  const [pattern, setPattern] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('q') ?? '^(a+)+$';
  });

  const [repeatCount, setRepeatCount] = useState<number>(35);
  const [sandboxInput, setSandboxInput] = useState<string>('aaaa');
  const [traceEnabled, setTraceEnabled] = useState<boolean>(false);
  const [activeBacktrackStep, setActiveBacktrackStep] = useState<BacktrackStep | null>(null);
  const [scannerOpen, setScannerOpen] = useState<boolean>(false);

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

  const dfaTrace: DfaTraceResult | null = useMemo(() => {
    if (!report.is_valid_syntax || !traceEnabled) return null;
    return trace_dfa_execution(pattern, sandboxInput) as DfaTraceResult;
  }, [pattern, sandboxInput, report.is_valid_syntax, traceEnabled]);

  const handleRunDfaMatcher = (pat: string, input: string): MatcherBenchmarkResult => {
    return run_dfa_matcher(pat, input) as MatcherBenchmarkResult;
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col">
      <Header
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
        onOpenScanner={() => setScannerOpen(true)}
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
              <VulnerabilityCard pattern={pattern} report={report} />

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

              <LiveSandboxPanel
                testInput={sandboxInput}
                onTestInputChange={(val) => {
                  setSandboxInput(val);
                  setActiveBacktrackStep(null);
                  setTraceEnabled(true);
                }}
                trace={dfaTrace}
                isActive={traceEnabled}
                onToggleActive={(active) => {
                  if (active) {
                    setActiveBacktrackStep(null);
                  }
                  setTraceEnabled(active);
                }}
                exploitSample={report.risk_level !== 'Safe' ? report.full_exploit_string : undefined}
              />

              <BacktrackDebuggerPanel
                pattern={pattern}
                report={report}
                externalDeactivate={traceEnabled}
                onActiveStepChange={(step) => {
                  setActiveBacktrackStep(step);
                  if (step) setTraceEnabled(false);
                }}
              />
            </>
          )}
        </div>

        <div className="lg:col-span-7 sticky top-6">
          <AutomataGraph
            nfaNodes={report.nfa_nodes}
            nfaEdges={report.nfa_edges}
            dfaNodes={report.dfa_nodes}
            dfaEdges={report.dfa_edges}
            productNodes={report.product_nodes}
            productEdges={report.product_edges}
            theme={theme}
            dfaTrace={dfaTrace}
            traceEnabled={traceEnabled}
            activeBacktrackStep={activeBacktrackStep}
          />
        </div>
      </main>

      <BatchScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onSelectPattern={(pat) => setPattern(pat)}
      />
    </div>
  );
}

export default App;
